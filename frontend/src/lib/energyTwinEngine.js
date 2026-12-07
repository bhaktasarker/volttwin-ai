/* eslint-disable */
import * as THREE from 'three';

export function initEnergyTwinEngine(config = {}) {
  if (typeof window === 'undefined') return () => {};

    const $ = id => document.getElementById(id);
    const TELEMETRY_API = config.telemetryUrl || '/api/v1/telemetry';
    const STATE_API_BASE = config.uiStateUrl || '/api/v1/ui-state';
    const FORECAST_API = config.forecastUrl || '/api/v1/forecast';
    const BUILDING_ID = config.buildingId || 'BLD_ENERGY_TWIN_01';

    let destroyed = false;
    let rafId = 0;
    const trackedIntervals = [];
    const trackedCleanups = [];
    const trackInterval = (fn, ms) => {
      const id = window.setInterval(fn, ms);
      trackedIntervals.push(id);
      return id;
    };
    const trackListener = (target, type, handler, opts) => {
      target.addEventListener(type, handler, opts);
      trackedCleanups.push(() => target.removeEventListener(type, handler, opts));
    };

    /* =========================================================================
       1. DEVICE SPECIFICATIONS & WATTAGE RANGES
       ========================================================================= */
    const DEV = {
      light:      { n: 'Light',                     min: 15,   max: 18,   c: '#f59e0b' },
      k_light:    { n: 'Kitchen Light',             min: 12,   max: 15,   c: '#fbbf24' },
      b_light:    { n: 'Balcony Light',             min: 5,    max: 8,    c: '#facc15' },
      w_light:    { n: 'Washroom Light',            min: 5,    max: 8,    c: '#fde047' },
      w_fan:      { n: 'Ventilation Fan',           min: 2,    max: 4,    c: '#38bdf8' },
      geyser:     { n: 'Water Geyser',              min: 1500, max: 2800, c: '#ea580c' },
      s_light:    { n: 'Staircase Lights (5 Floors)', min: 60, max: 75,   c: '#f59e0b' },
      l_light:    { n: 'Lift Cabin Light',          min: 15,   max: 20,   c: '#fde047' },
      l_fan:      { n: 'Lift Wall Fan (Vertical)',  min: 40,   max: 55,   c: '#38bdf8' },
      l_cctv:     { n: 'Lift Cabin CCTV',           min: 2,    max: 15,   c: '#64748b' },
      l_motor:    { n: 'Lift Traction Motor',       min: 3500, max: 5000, idleMin: 120, idleMax: 180, c: '#ef4444' },
      fan:        { n: 'Fan',                       min: 90,   max: 120,  c: '#38bdf8' },
      h_fan:      { n: 'Hall Fan',                  min: 80,   max: 110,  c: '#0284c7' },
      ac:         { n: 'AC (1 Ton)',                min: 1000, max: 1500, c: '#ef4444' },
      heater:     { n: 'Room Heater',               min: 1200, max: 1650, c: '#fb923c' },
      charger:    { n: 'Phone Chargers',            min: 30,   max: 45,   c: '#10b981' },
      kettle:     { n: 'Electric Kettle',           min: 1500, max: 2400, c: '#e11d48' },
      oven:       { n: 'Micro Oven',                min: 800,  max: 1000, c: '#d97706' },
      rice:       { n: 'Rice Cooker',               min: 600,  max: 900,  wMin: 30, wMax: 50, c: '#84cc16' },
      fridge:     { n: 'Fridge',                    min: 300,  max: 450,  c: '#22c55e' },
      washer:     { n: 'Washing Machine',           min: 400,  max: 2000, c: '#0ea5e9' },
      induction:  { n: 'Induction Oven',            min: 1800, max: 2200, c: '#dc2626' },
      blender:    { n: 'Mixer Blender',             min: 250,  max: 500,  c: '#8b5cf6' },
      desktop:    { n: 'Desktop PC',                min: 650,  max: 750,  c: '#6366f1' },
      tv:         { n: 'Smart TV',                  min: 50,   max: 65,   c: '#a855f7' },
      router:     { n: 'WiFi Router',               min: 5,    max: 20,   c: '#14b8a6' },
      cctv:       { n: 'CCTV Camera',               min: 2,    max: 15,   c: '#64748b' },
      p_cctv:     { n: 'Parking CCTV (2 Cameras)',  min: 4,    max: 30,   c: '#64748b' },
      gate_cctv:  { n: 'Front Gate CCTVs (2x)',     min: 4,    max: 30,   c: '#475569' },
      roof_cctv:  { n: 'Roof CCTV Camera',          min: 2,    max: 15,   c: '#475569' },
      p_light:    { n: 'Parking Lights',            min: 120,  max: 160,  c: '#f59e0b' },
      ev_charger: { n: 'EV Charger',                min: 3200, max: 3600, c: '#10b981' },
      chiller:    { n: 'Display Chiller',           min: 950,  max: 1450, c: '#06b6d4' },
      pos_reg:    { n: 'POS Checkout Counters',     min: 180,  max: 320,  c: '#6366f1' },
      treadmill:  { n: 'Electric Treadmill',        min: 600,  max: 700,  c: '#ef4444' },
      ex_bike:    { n: 'Exercise Bike',             min: 100,  max: 180,  c: '#0ea5e9' },
      vib_plate:  { n: 'Vibration Plate',           min: 150,  max: 220,  c: '#8b5cf6' },
      sub_pump:   { n: 'Submersible Pump (1.5 HP)', min: 1500, max: 2450, c: '#0284c7' }
    };

    const IDLE_WATT_RANGES = {
      ac:         { min: 4,  max: 8 },
      heater:     { min: 2,  max: 5 },
      geyser:     { min: 5,  max: 10 },
      tv:         { min: 1,  max: 3 },
      desktop:    { min: 5,  max: 12 },
      oven:       { min: 2,  max: 4 },
      rice:       { min: 30, max: 50 },
      induction:  { min: 2,  max: 5 },
      kettle:     { min: 15, max: 25 },
      washer:     { min: 3,  max: 6 },
      chiller:    { min: 15, max: 30 },
      pos_reg:    { min: 12, max: 22 },
      ev_charger: { min: 5,  max: 12 },
      treadmill:  { min: 4,  max: 8 },
      ex_bike:    { min: 2,  max: 5 },
      vib_plate:  { min: 2,  max: 5 },
      fan:        { min: 2,  max: 4 },
      h_fan:      { min: 2,  max: 4 }
    };
    const isIdleCapable = d => Object.prototype.hasOwnProperty.call(IDLE_WATT_RANGES, d);

    const rooms = [];
    const balconies = [];
    let nextId = 0;

    /* Underground Basement (f = -2, Y = -1.65m to +1.05m): Ceiling meets the 1st-Floor slab flush at Y = +1.05m */
    rooms.push({
      id: nextId++, f: -2, c: 0, w: 17.2, d: 8.0, h: 2.70, isParking: true,
      name: 'Basement Parking B1', kind: 'Underground Parking', devs: ['p_light', 'p_cctv', 'ev_charger'],
      pos: new THREE.Vector3(0, -0.30, -1.95)
    });

    /* Floor 1 (f = 0, Y = +1.05m to 3.75m): Elevated Super Shop accessed via wide central front stairs */
    rooms.push({
      id: nextId++, f: 0, c: 0, w: 17.2, d: 8.0, isSuperShop: true,
      name: 'Super Shop 101', kind: 'Super Shop & Grocery', devs: ['light', 'ac', 'chiller', 'pos_reg', 'cctv'],
      pos: new THREE.Vector3(0, 2.25, -1.95)
    });

    /* Front Gate Security Zone (2 CCTVs mounted on 1st-Floor Roof facing Car & Public Gates) */
    const gateSecurityRoom = {
      id: nextId++, f: 0, c: -2, isGateZone: true, w: 17.4, d: 0.9, h: 0.7,
      name: 'Front Gates', kind: 'Gate Security CCTVs (2x)', devs: ['gate_cctv'],
      pos: new THREE.Vector3(0, 3.80, 2.15)
    };
    rooms.push(gateSecurityRoom);

    /* Ground Floor Pump Room behind the Staircase (X = -10.2, Z = -5.2) */
    const pumpRoom = {
      id: nextId++, f: 0, c: -1, isPumpRoom: true, w: 2.6, d: 2.2, h: 2.4,
      name: 'Pump Room', kind: '1.5 HP Water Pump', devs: ['sub_pump', 'light'],
      pos: new THREE.Vector3(-10.2, 2.25, -5.25)
    };
    rooms.push(pumpRoom);

    /* Floors 2, 3 & 4 (f=1..3): Rooms sit cleanly on floor slabs at Y = f * 2.7 + 1.05 */
    const MID_SPECS = [
      ['Bedroom',        ['light', 'fan', 'ac', 'heater', 'charger']],
      ['Kitchen',        ['k_light', 'kettle', 'oven', 'rice', 'fridge', 'washer', 'induction', 'blender']],
      ['Study Room',     ['light', 'fan', 'desktop']],
      ['Hall Room',      ['tv', 'light', 'h_fan', 'router', 'cctv']],
      ['Guest Bedroom',  ['light', 'fan', 'ac']]
    ];
    const BACK_SPECS = [
      ['Back Bedroom',   ['light', 'fan', 'ac']],
      ['Dining Room',    ['light', 'fan']],
      ['Back Bedroom',   ['light', 'fan', 'heater']],
      ['Back Living',    ['light', 'h_fan', 'tv', 'ac']],
      ['Master Bedroom', ['light', 'fan', 'ac', 'charger']]
    ];

    for (let f = 1; f < 4; f++) {
      const y = f * 2.7 + 2.25;
      for (let c = 0; c < 5; c++) {
        const x = (c - 2) * 3.45;
        const midNum = `${f + 1}0${c + 1}`;
        const backNum = `${f + 1}${String(c + 6).padStart(2, '0')}`;

        const midRoom = {
          id: nextId++, f, c, row: 'mid', w: 3.3, d: 3.8,
          name: `Room ${midNum}`, kind: MID_SPECS[c][0], devs: [...MID_SPECS[c][1], 'b_light'],
          pos: new THREE.Vector3(x, y, 0)
        };
        rooms.push(midRoom);

        balconies.push({
          f, c, midRoomId: midRoom.id, w: 3.3, d: 1.7,
          pos: new THREE.Vector3(x, y, 2.85),
          pots: (c % 2 === 1) ? 2 : 1,
          flowerColor: [0xec4899, 0xf43f5e, 0xf97316, 0xa855f7, 0xeab308][(f * 5 + c) % 5]
        });

        const backRoom = {
          id: nextId++, f, c, row: 'back', w: 3.3, d: 3.8,
          name: `Room ${backNum}`, kind: BACK_SPECS[c][0], devs: [...BACK_SPECS[c][1]],
          pos: new THREE.Vector3(x, y, -3.9)
        };
        rooms.push(backRoom);

        if (BACK_SPECS[c][0].includes('Bedroom') && c !== 4) {
          const washRoom = {
            id: nextId++, f, c, row: 'wash', isWashroom: true,
            parentBackId: backRoom.id,
            w: 1.45, d: 1.25,
            name: `Washroom ${backNum}`, kind: `Attached Bath (${backNum})`,
            devs: ['w_light', 'w_fan', 'geyser'],
            pos: new THREE.Vector3(x + 0.88, y - 0.04, -5.15)
          };
          backRoom.washId = washRoom.id;
          rooms.push(washRoom);
        }
      }
    }

    /* Floor 5 (f=4): Large Gymnasium sitting cleanly on 5th-floor slab (Y = 11.85m) */
    const gymRoom = {
      id: nextId++, f: 4, c: 0, row: 'gym', isGym: true,
      w: 10.2, d: 7.7,
      name: 'Gym 501', kind: 'Fitness & Gym (6-Room Area)',
      devs: ['treadmill', 'ex_bike', 'vib_plate', 'charger', 'ac', 'light', 'cctv', 'b_light'],
      pos: new THREE.Vector3(-3.45, 4 * 2.7 + 2.25, -1.95)
    };
    rooms.push(gymRoom);

    balconies.push({
      f: 4, c: 0, midRoomId: gymRoom.id, w: 10.2, d: 1.7,
      pos: new THREE.Vector3(-3.45, 4 * 2.7 + 2.25, 2.85),
      pots: 4,
      flowerColor: 0x10b981
    });

    /* Left Staircase Tower (B1–Roof: Y = -1.65m to +17.25m) */
    const stairRoom = {
      id: nextId++, f: -1, isStair: true, w: 2.6, d: 4.2, h: 18.9,
      name: 'Staircase', kind: 'Stairs (B1–Roof)', devs: ['s_light'],
      pos: new THREE.Vector3(-10.2, 7.80, -1.9)
    };
    rooms.push(stairRoom);

    /* Right Elevator / Lift Shaft (B1–F5: Y = -1.65m to +15.85m) */
    const liftRoom = {
      id: nextId++, f: -1, isLift: true, w: 2.4, d: 2.6, h: 17.5,
      name: 'Elevator Lift', kind: 'Lift Shaft (B1–F5)', devs: ['l_motor', 'l_fan', 'l_light', 'l_cctv'],
      pos: new THREE.Vector3(10.1, 7.10, -1.9)
    };
    rooms.push(liftRoom);

    /* 5th-Floor Rooftop Section (sitting on the 5th-floor roof slab at Y = 14.55m) */
    const roofRoom = {
      id: nextId++, f: 5, c: 0, isRoof: true, w: 17.4, d: 8.1, h: 1.1,
      name: 'Roof', kind: '5th Floor Rooftop & CCTV', devs: ['roof_cctv'],
      pos: new THREE.Vector3(0, 15.10, -1.95)
    };
    rooms.push(roofRoom);

    /* =========================================================================
       2. ELEVATOR LIFT & WATER TANK STATE MACHINES
       ========================================================================= */
    const lift = {
      serviceOn: true,
      curFloor: 0,
      y: 1.10,
      targetFloor: 0,
      queue: [],
      doorOpen: 0,
      state: 'IDLE',
      waitTimer: 0,
      callNotice: '',
      passengerInside: false
    };

    const waterSys = {
      capacityL: 3000,
      levelL: 1650,
      pumpOn: true,
      flowRateLps: 4.5
    };

    const floorNameShort = idx => idx === -1 ? 'Basement B1' : `Floor ${idx + 1}`;

    function requestLift(floorIdx, source) {
      if (!lift.serviceOn) {
        lift.callNotice = 'Lift services closed for now.';
        ui();
        return;
      }
      lift.callNotice = source === 'hall'
        ? `Hall call from ${floorNameShort(floorIdx)}`
        : `Cabin button pressed: ${floorNameShort(floorIdx)}`;
      if (source === 'cabin') lift.passengerInside = true;

      if (lift.curFloor === floorIdx && (lift.state === 'IDLE' || lift.state === 'WAITING' || lift.state === 'DOOR_OPENING')) {
        lift.state = 'DOOR_OPENING';
        lift.waitTimer = 2.5;
        ui();
        return;
      }
      if (!lift.queue.includes(floorIdx)) {
        lift.queue.push(floorIdx);
      }
            saveUiStateToServer({ liftFloor: floorIdx });

      ui();
    }

    function updateLiftPhysics(dt) {
      if (!lift.serviceOn) {
        lift.queue = [];
        lift.state = 'CLOSED';
        lift.doorOpen = Math.max(0, lift.doorOpen - dt * 1.8);
        return;
      }
      if (lift.state === 'CLOSED') lift.state = 'IDLE';

      if (lift.state === 'IDLE') {
        if (lift.queue.length > 0) {
          lift.targetFloor = lift.queue[0];
          if (lift.targetFloor === lift.curFloor) {
            lift.queue.shift();
            lift.state = 'DOOR_OPENING';
            lift.waitTimer = 2.5;
          } else {
            lift.state = 'MOVING';
          }
        }
      } else if (lift.state === 'MOVING') {
        if (lift.doorOpen > 0.01) {
          lift.doorOpen = Math.max(0, lift.doorOpen - dt * 2.2);
          return;
        }
        const goalY = lift.targetFloor * 2.7 + 1.10;
        const diff = goalY - lift.y;
        const speed = 2.4;
        if (Math.abs(diff) <= speed * dt) {
          lift.y = goalY;
          lift.curFloor = lift.targetFloor;
          lift.queue.shift();
          lift.state = 'DOOR_OPENING';
          lift.waitTimer = 2.6;
          ui();
        } else {
          lift.y += Math.sign(diff) * speed * dt;
          const approx = Math.round((lift.y - 1.10) / 2.7);
          if (approx !== lift.curFloor) {
            lift.curFloor = approx;
            if (sel === liftRoom) ui();
          }
        }
      } else if (lift.state === 'DOOR_OPENING') {
        lift.doorOpen = Math.min(1, lift.doorOpen + dt * 1.8);
        if (lift.doorOpen >= 0.99) lift.state = 'WAITING';
      } else if (lift.state === 'WAITING') {
        lift.waitTimer -= dt;
        if (lift.waitTimer <= 0) lift.state = 'DOOR_CLOSING';
      } else if (lift.state === 'DOOR_CLOSING') {
        lift.doorOpen = Math.max(0, lift.doorOpen - dt * 1.8);
        if (lift.doorOpen <= 0.01) {
          lift.doorOpen = 0;
          lift.state = 'IDLE';
          ui();
        }
      }
    }

    /* =========================================================================
       3. POWER SIMULATION & DATA STORE
       ========================================================================= */
    const state = {};
    const PHONE_COUNT_KEY = 'et_phone_count_v1';
    let phoneCount = 2;
    try {
      const savedPhoneCount = Number(localStorage.getItem(PHONE_COUNT_KEY));
      if (Number.isInteger(savedPhoneCount) && savedPhoneCount >= 0 && savedPhoneCount <= 3) {
        phoneCount = savedPhoneCount;
      }
    } catch (e) {}

    function setPhoneCount(value, persistServer = false) {
      const next = Math.max(0, Math.min(3, Math.trunc(Number(value) || 0)));
      phoneCount = next;
      try {
        localStorage.setItem(PHONE_COUNT_KEY, String(phoneCount));
      } catch (e) {}
      if (persistServer && typeof saveUiStateToServer === 'function') {
        saveUiStateToServer({ phoneCount });
      }
      return phoneCount;
    }

    const K = (r, d) => r.id + '.' + d;

    function hashDeviceKey(str) {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return (h >>> 0) / 4294967295;
    }

    function deterministicWatt(key, lo, hi, simSec = Math.floor(Date.now() / 1000)) {
      const span = hi - lo;
      if (span <= 0) return lo;
      const seed = hashDeviceKey(key);
      const t = Number.isFinite(simSec) ? simSec : Math.floor(Date.now() / 1000);
      const wave =
        0.5 +
        0.30 * Math.sin(t * 0.17 + seed * 62.8318) +
        0.18 * Math.sin(t * 0.43 + seed * 125.6637);
      const ratio = Math.min(1, Math.max(0, wave));
      return lo + ratio * span;
    }

       function nextSmoothWatt(key, min, max, active, simSec = Math.floor(Date.now() / 1000)) {
      if (!active || !Number.isFinite(min) || !Number.isFinite(max)) {
        delete state[key];
        return 0;
      }
      const lo = Math.min(min, max);
      const hi = Math.max(min, max);
      state[key] = deterministicWatt(key, lo, hi, simSec);
      return state[key];
    }

    function pw(r, d, m, useSmooth = true) {
  if (!r || !d || !DEV[d]) return 0;
  const k = K(r, d), cfg = DEV[d];

  // Lift traction motor and cabin fan remain energized whenever lift service is enabled.
  const liftEssential = Boolean(lift && lift.serviceOn && (d === 'l_motor' || d === 'l_fan'));
  // Other devices manually switched OFF return 0 W.
  if (off && off[k] && !liftEssential) {
    if (useSmooth) delete state[k];
    return 0;
  }

  let lo = Number.isFinite(cfg.min) ? cfg.min : 10;
  let hi = Number.isFinite(cfg.max) ? cfg.max : lo;

  // Remote/standby idle mode explicitly toggled by user: device stays ON at low standby wattage.
  if (isIdleCapable(d) && idle && idle[k]) {
    const idleCfg = IDLE_WATT_RANGES[d];
    const minW = Math.min(idleCfg.min, idleCfg.max);
    const maxW = Math.max(idleCfg.min, idleCfg.max);
    const simSec = Math.floor(Date.now() / 1000);
    if (!useSmooth) return deterministicWatt(k, minW, maxW, simSec);
    return nextSmoothWatt(k, minW, maxW, true, simSec);
  }

  const safeMin = Number.isFinite(m) ? m : 0;
  const s = (Number.isFinite(r.id) ? r.id : 0) + 1;
  // Negative time (e.g., midnight wrap-around during history init) safely normalized to [0, 24)
  const rawHour = (safeMin / 60 + (s % 3) * 0.4) % 24;
  const h = (rawHour + 24) % 24;

  let active = false;

  if (d === 's_light') active = true;
  else if (d === 'b_light') active = (h >= 17.5 || h < 6.5);
  else if (d === 'w_light') active = ((h >= 6 && h < 9.5) || (h >= 18 && h < 23.5));
  else if (d === 'w_fan') active = ((h >= 6 && h < 10) || (h >= 17.5 && h < 23.5));
  else if (d === 'sub_pump') {
    const pumpKey = K(pumpRoom, 'sub_pump');
    active = Boolean(waterSys && waterSys.pumpOn && !off[pumpKey] && waterSys.levelL < waterSys.capacityL);
  }
  else if (isIdleCapable(d)) active = true;
  else if (d === 'l_light' || d === 'l_fan' || d === 'l_cctv') active = Boolean(lift && lift.serviceOn);
  else if (d === 'l_motor') {
    if (!lift || !lift.serviceOn) { if (useSmooth) delete state[k]; return 0; }
    if (lift.state === 'MOVING') { active = true; lo = cfg.min; hi = cfg.max; }
    else {
      active = true;
      lo = Number.isFinite(cfg.idleMin) ? cfg.idleMin : cfg.min;
      hi = Number.isFinite(cfg.idleMax) ? cfg.idleMax : cfg.max;
    }
  }
  else if (d === 'chiller') active = true;
  else if (d === 'pos_reg') active = (h >= 8 && h < 23);
  else if (d === 'light' || d === 'k_light') active = (r.isPumpRoom || r.isSuperShop) ? true : r.isGym ? ((h >= 5.5 && h < 23)) : (h >= 17.5 || h < 1.5 || (h >= 5 && h < 7.5));
  else if (d === 'p_light') active = true;
  else if (d === 'ev_charger') active = (h >= 18 && h < 23) || (h >= 8 && h < 11);
  else if (d === 'fan' || d === 'h_fan') active = (h >= 9 && h < 23.5);
  else if (d === 'ac') active = r.isSuperShop ? (h >= 8.5 && h < 22.5) : r.isGym ? ((h >= 6 && h < 11) || (h >= 16 && h < 22)) : ((h >= 12.5 && h < 17.5) || h >= 21.5 || h < 5.5);
  else if (d === 'heater') active = (h >= 6 && h < 8) || (h >= 20 && h < 22);
    else if (d === 'charger') {
    const count = Math.max(0, Math.min(10, Math.floor(Number(phoneCount) || 0)));
    if (count === 0) {
      if (useSmooth) delete state[k];
      return 0;
    }
    active = true;
    lo = cfg.min * count;
    hi = cfg.max * count;
  }

  else if (d === 'fridge') active = true;
  else if (d === 'washer') active = ((h >= 8.5 && h < 9.6) || (h >= 18.2 && h < 19.3));
  else if (d === 'kettle') active = (h >= 7 && h < 7.2) || (h >= 16.5 && h < 16.7) || (h >= 21 && h < 21.2);
  else if (d === 'oven') active = (h >= 8 && h < 8.3) || (h >= 13.5 && h < 13.8) || (h >= 20.5 && h < 20.8);
  else if (d === 'rice') {
    if ((h >= 11.5 && h < 12.3) || (h >= 19 && h < 19.8)) { active = true; lo = cfg.min; hi = cfg.max; }
    else if ((h >= 12.3 && h < 14.5) || (h >= 19.8 && h < 22)) {
      active = true;
      lo = Number.isFinite(cfg.wMin) ? cfg.wMin : cfg.min;
      hi = Number.isFinite(cfg.wMax) ? cfg.wMax : cfg.max;
    }
  }
  else if (d === 'induction') active = (h >= 7.5 && h < 8.5) || (h >= 12 && h < 13.2) || (h >= 19.5 && h < 20.5);
  else if (d === 'blender') active = (h >= 8.2 && h < 8.35) || (h >= 17 && h < 17.15);
  else if (d === 'desktop') active = (h >= 9 && h < 13) || (h >= 15 && h < 23.5);
  else if (d === 'tv') active = (h >= 18 && h < 23.5);
  else if (d === 'router' || d === 'cctv' || d === 'p_cctv' || d === 'gate_cctv' || d === 'roof_cctv') active = true;

  // Respect the device operating schedule; inactive devices consume no power.
  if (!active) {
    if (useSmooth) delete state[k];
    return 0;
  }

  const minW = Math.min(lo, hi), maxW = Math.max(lo, hi);
  const simSec = Math.floor(Date.now() / 1000);
  if (!useSmooth) return deterministicWatt(k, minW, maxW, simSec);
  return nextSmoothWatt(k, minW, maxW, true, simSec);
}

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyDayLedger(dateKey = getTodayKey()) {
  return {
    date: dateKey,
    lastTickMs: Date.now(),
    buildingKwh: 0,
    roomKwh: {} // { [roomId]: number }
  };
}

let dayLedger = loadDayLedger();

function loadDayLedger() {
  const today = getTodayKey();
  const storageKey = 'energy_today_ledger_v1';
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return createEmptyDayLedger(today);
    const parsed = JSON.parse(raw);
    // Rat 12 tar por date change hole automatic 0 theke notun din shuru hobe
    if (parsed.date !== today) {
      const fresh = createEmptyDayLedger(today);
      localStorage.setItem(storageKey, JSON.stringify(fresh));
      return fresh;
    }
    return {
      date: today,
      lastTickMs: Number(parsed.lastTickMs) || Date.now(),
      buildingKwh: Math.max(0, Number(parsed.buildingKwh) || 0),
      roomKwh: parsed.roomKwh && typeof parsed.roomKwh === 'object' ? parsed.roomKwh : {}
    };
  } catch {
    return createEmptyDayLedger(today);
  }
}

function saveDayLedger() {
  try {
    localStorage.setItem('energy_today_ledger_v1', JSON.stringify(dayLedger));
  } catch {}
}


    const N = 144, TARIFF = 10;
    let off = {}; try { off = JSON.parse(localStorage.getItem('et_off') || '{}'); } catch (e) {}
    let idle = {}; try { idle = JSON.parse(localStorage.getItem('et_idle') || '{}'); } catch (e) {}
    let hist = {}, ek = {}, saved = 0, alerts = [], lastA = {}, role = 'manager', assignedFloor = null, sel = null, dsel = null, fl = 'all', zoneFilter = 'all';
    const isReadOnlyRole = () => role === 'owner';
    const GENERAL_FLOOR_NAMES = {
      0: '1st Floor (Super Shop 101)',
      1: '2nd Floor',
      2: '3rd Floor',
      3: '4th Floor'
    };
    const isRoomAllowed = r => {
      if (!r) return false;
      if (role !== 'general') return true;
      if (assignedFloor === 0) return Boolean(r.isSuperShop);
      if (assignedFloor === 1 || assignedFloor === 2 || assignedFloor === 3) return r.f === assignedFloor;
      return false;
    };
    const initNow = new Date();
    let sm = initNow.getHours() * 60 + initNow.getMinutes() + initNow.getSeconds() / 60;

    if (off[K(pumpRoom, 'sub_pump')]) waterSys.pumpOn = false;

    rooms.forEach(r => r.devs.forEach(d => {
      const a = []; let e = 0;
      for (let i = N - 1; i >= 0; i--) {
        const m = sm - i * (1 / 60);
        const v = off[K(r, d)] ? 0 : pw(r, d, m, true);
        a.push(v); e += v * (1 / 3600000);
      }
      hist[K(r, d)] = a; ek[K(r, d)] = e;
    }));
      rooms.forEach(r => {
      const savedRoomKwh = Number(dayLedger.roomKwh[String(r.id ?? r.name)]) || 0;
      const baseSum = r.devs.reduce((s, d) => s + ek[K(r, d)], 0);
      if (savedRoomKwh > 0 && baseSum > 0) {
        r.devs.forEach(d => { ek[K(r, d)] = (ek[K(r, d)] / baseSum) * savedRoomKwh; });
      }
    });

    const fmt = n => n.toFixed(1) + ' W', tk = n => 'Tk ' + (n * TARIFF).toFixed(2);
    const rw = r => r.devs.reduce((s, d) => s + hist[K(r, d)][N - 1], 0);
    const rk = r => r.devs.reduce((s, d) => s + ek[K(r, d)], 0);
    const rh = r => Array.from({ length: N }, (_, i) => r.devs.reduce((s, d) => s + hist[K(r, d)][i], 0));
    const col = w => w < 800 ? 'var(--ok)' : w < 2500 ? 'var(--md)' : 'var(--hi)';
    const clock = () =>
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

            const pumpKey = K(pumpRoom, 'sub_pump');
    const AUTO_ON_LITERS = 600;
    const AUTO_OFF_LITERS = 3000;

    function syncWaterPumpState(nextPumpOn, persistServer = false) {
      if (typeof waterSys === 'undefined') return;
      // Tank full (3000L) thakle manually ON korle ektu headroom (2950L) dibe jate sathe sathe off na hoy
      if (nextPumpOn && waterSys.levelL >= waterSys.capacityL) {
        waterSys.levelL = waterSys.capacityL - 50;
      }
      waterSys.pumpOn = Boolean(nextPumpOn);

      if (waterSys.pumpOn) delete off[pumpKey];
      else off[pumpKey] = 1;

      if (hist[pumpKey]) {
        hist[pumpKey][N - 1] = waterSys.pumpOn ? pw(pumpRoom, 'sub_pump', sm, true) : 0;
      }
      if (!waterSys.pumpOn) delete state[pumpKey];

      try {
        localStorage.setItem('et_off', JSON.stringify(off));
      } catch (e) {}

      if (persistServer && typeof saveUiStateToServer === 'function') {
        lastLocalSwitchMutationAt = Date.now();
        saveUiStateToServer({
          waterTankLiters: Math.round(waterSys.levelL),
          waterPumpOn: waterSys.pumpOn,
          deviceOffState: off
        });
      }
    }

    if (off[pumpKey]) waterSys.pumpOn = false;

    if (typeof waterSys !== 'undefined') {
      if (!waterSys.pumpOn && waterSys.levelL <= AUTO_ON_LITERS) {
        syncWaterPumpState(true, false);
      } else if (waterSys.pumpOn && waterSys.levelL >= AUTO_OFF_LITERS) {
        syncWaterPumpState(false, false);
      }
    }
  function accumulateTodayEnergy(roomsList, activeWattsFn, fallbackDtHours = 0) {
  const today = getTodayKey();
  const nowMs = Date.now();

  if (dayLedger.date !== today) {
    dayLedger = createEmptyDayLedger(today);
    dayLedger.lastTickMs = nowMs;
    for (const k in ek) ek[k] = 0;
    saved = 0;
    saveDayLedger();
    if (isUiStateReady && typeof saveUiStateToServer === 'function') {
      saveUiStateToServer({ dayLedger });
    }
    return;
  }

  const wallSec = Math.max(0, Math.min(60, (nowMs - dayLedger.lastTickMs) / 1000));
  dayLedger.lastTickMs = nowMs;
  const dtHours = fallbackDtHours > 0 ? fallbackDtHours : (wallSec / 3600);
  if (dtHours <= 0) return;

  let totalAddedKwh = 0;

  for (const room of roomsList || []) {
    const roomId = String(room.id ?? room.name);
    const roomWatts = Math.max(0, Number(activeWattsFn(room)) || 0);
    const addedKwh = (roomWatts / 1000) * dtHours;

    dayLedger.roomKwh[roomId] = (Number(dayLedger.roomKwh[roomId]) || 0) + addedKwh;
    totalAddedKwh += addedKwh;
  }

  dayLedger.buildingKwh = Math.max(0, Number(dayLedger.buildingKwh) || 0) + totalAddedKwh;
  saveDayLedger();
}

function getTodaySummary(roomId = null, ratePerKwh = TARIFF) {
  const today = getTodayKey();
  if (dayLedger.date !== today) {
    dayLedger = createEmptyDayLedger(today);
    saveDayLedger();
  }

  const kwh = roomId !== null && roomId !== undefined
    ? Math.max(0, Number(dayLedger.roomKwh[String(roomId)]) || 0)
    : Math.max(0, Number(dayLedger.buildingKwh) || 0);

  const costTk = kwh * Math.max(0, Number(ratePerKwh) || 0);

  return {
    kwh: Number(kwh.toFixed(2)),
    costTk: Number(costTk.toFixed(2))
  };
}

function sample(dtMinutes) {
  const prevDay = Math.floor(sm / 1440);
  const spdVal = +($('spd')?.value || 1);
  if (spdVal === 1) {
    const now = new Date();
    sm = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  } else {
    sm += dtMinutes;
  }
  if (Math.floor(sm / 1440) !== prevDay) { for (const k in ek) ek[k] = 0; saved = 0; }
  const dtHours = dtMinutes / 60;
  const dtSec = dtMinutes * 60;

  const pumpRunning = waterSys.pumpOn && !off[pumpKey];
  if (pumpRunning && waterSys.levelL < waterSys.capacityL) {
    waterSys.levelL = Math.min(waterSys.capacityL, waterSys.levelL + waterSys.flowRateLps * dtSec);
  } else {
    waterSys.levelL = Math.max(300, waterSys.levelL - 0.18 * dtSec);
  }

  // Auto float-switch control: <= 600L hole auto ON, >= 3000L hole auto OFF
  if (!waterSys.pumpOn && waterSys.levelL <= AUTO_ON_LITERS) {
    syncWaterPumpState(true, true);
  } else if (waterSys.pumpOn && waterSys.levelL >= AUTO_OFF_LITERS) {
    syncWaterPumpState(false, true);
  }

  rooms.forEach(r => {
    let tot = 0; const on = {};
    r.devs.forEach(d => {
      const k = K(r, d);
      const raw = pw(r, d, sm, true);
      const v = off[k] ? 0 : raw;
      if (off[k]) { delete state[k]; saved += raw * dtHours / 1000; }
      hist[k].push(v); hist[k].shift();
      ek[k] += v * dtHours / 1000;
      tot += v; on[d] = v > 0;
    });
    const add = (key, s) => { if (sm - (lastA[key] || -999) < 30) return; lastA[key] = sm; alerts.unshift({ t: clock(), r: r.name, s }); alerts = alerts.slice(0, 8); };
    if (tot > 5200) add(r.id + 'hi', 'High load, ' + fmt(tot));
    if (on.heater && on.ac) add(r.id + 'both', 'Heater and AC are on together');
  });

  // Prottek tick-e date check + real wall-clock dtHours onujayi room o whole building kWh update & localStorage save
  accumulateTodayEnergy(rooms, r => rw(r), 0);
}


    /* =========================================================================
       4. 3D SCENE, VISIBLE UNDERGROUND BASEMENT, ZERO-CROSSING GATES & ROOF TANK
       ========================================================================= */
    const el = $('stage'), R = new THREE.WebGLRenderer({ antialias: true, alpha: true }), cv = R.domElement;
    R.setPixelRatio(Math.min(devicePixelRatio, 2)); el.querySelectorAll('canvas').forEach(c => c.remove()); el.appendChild(cv);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, .1, 180);
    scene.add(new THREE.AmbientLight(0xffffff, .88));
    const dl = new THREE.DirectionalLight(0xffffff, .65); dl.position.set(12, 24, 18); scene.add(dl);
    const dl2 = new THREE.DirectionalLight(0xe2e8f0, .35); dl2.position.set(-14, 12, -16); scene.add(dl2);

    function label(t, bgCol) {
      const c = document.createElement('canvas'); c.width = 260; c.height = 64; const x = c.getContext('2d');
      if (bgCol) {
        x.fillStyle = bgCol; x.beginPath(); x.roundRect(8, 10, 244, 44, 12); x.fill();
      }
      x.font = 'bold 24px "Inter", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,.65)'; x.strokeText(t, 130, 33); x.fillStyle = '#fff'; x.fillText(t, 130, 33);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
      s.scale.set(1.95, .50, 1); return s;
    }

    const roofTankGroup = new THREE.Group();
    const pipeFlowPulses = [];
    let tankWaterMesh = null;

    (function buildGaziTankAndPipeline() {
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const roofY = 5 * 2.7 + 1.05;

      const stand = new THREE.Mesh(bx(2.3, 0.35, 2.3), M(0x64748b));
      stand.position.set(6.4, roofY + 0.18, -4.1);
      roofTankGroup.add(stand);

      const tankX = 6.4, tankZ = -4.1, tankBaseY = roofY + 0.35;
      const tankShellMat = new THREE.MeshLambertMaterial({ color: 0x0f172a, transparent: true, opacity: 0.72 });
      const tankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.85, 24), tankShellMat);
      tankBody.position.set(tankX, tankBaseY + 0.925, tankZ);

      [0.35, 0.75, 1.15, 1.55].forEach(ry => {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.965, 0.03, 10, 24), M(0x020617));
        rib.rotation.x = Math.PI / 2;
        rib.position.set(tankX, tankBaseY + ry, tankZ);
        roofTankGroup.add(rib);
      });

      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 0.22, 24), M(0x0f172a));
      dome.position.set(tankX, tankBaseY + 1.96, tankZ);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.14, 16), M(0x16a34a));
      lid.position.set(tankX, tankBaseY + 2.12, tankZ);

      const waterMat = new THREE.MeshLambertMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, transparent: true, opacity: 0.85 });
      tankWaterMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 1.75, 20), waterMat);
      tankWaterMesh.position.set(tankX, tankBaseY + 0.90, tankZ);

      const tankLbl = label('GAZI TANK 3000L', '#0f172a');
      tankLbl.position.set(tankX, tankBaseY + 2.55, tankZ);
      tankLbl.scale.set(2.2, 0.58, 1);

      roofTankGroup.add(tankBody, dome, lid, tankWaterMesh, tankLbl);

      const pipeMat = M(0x0284c7);
      const jointMat = M(0x1e293b);
      const addPipe = (w, h, d, x, y, z) => {
        const p = new THREE.Mesh(bx(w, h, d), pipeMat);
        p.position.set(x, y, z);
        roofTankGroup.add(p);
      };
      addPipe(0.11, 0.11, 1.0, -10.2, 2.00, -5.75);
      addPipe(0.12, 14.9, 0.12, -10.2, 9.45, -6.25);
      addPipe(16.6, 0.11, 0.11, -1.9, 16.90, -6.25);
      addPipe(0.11, 0.11, 2.15, 6.4, 16.90, -5.18);
      addPipe(0.11, 0.35, 0.11, 6.4, 16.73, -4.1);

      [[-10.2, 2.00, -6.25], [-10.2, 16.90, -6.25], [6.4, 16.90, -6.25], [6.4, 16.90, -4.1]].forEach(([jx, jy, jz]) => {
        const j = new THREE.Mesh(bx(0.18, 0.18, 0.18), jointMat);
        j.position.set(jx, jy, jz);
        roofTankGroup.add(j);
      });

      const pulseMat = M(0x7dd3fc, 0x38bdf8);
      for (let i = 0; i < 18; i++) {
        const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), pulseMat);
        roofTankGroup.add(pulse);
        pipeFlowPulses.push({ mesh: pulse, offset: i / 18 });
      }
    })();
    scene.add(roofTankGroup);

    /* Roof Parapet Railing */
    (function buildRoofRailing() {
      const rg = new THREE.Group();
      const M = c => new THREE.MeshLambertMaterial({ color: c });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const roofY = 5 * 2.7 + 1.05;
      const railH = 1.05;
      const xMin = -8.75, xMax = 8.75, zMin = -6.0, zMax = 2.2;

      const addEdge = (len, x, z, rotY) => {
        const eg = new THREE.Group();
        const curb = new THREE.Mesh(bx(len, 0.22, 0.16), M(0x94a3b8)); curb.position.y = 0.11;
        const topBar = new THREE.Mesh(bx(len, 0.06, 0.08), M(0x1e293b)); topBar.position.y = railH;
        const midBar = new THREE.Mesh(bx(len, 0.04, 0.05), M(0x475569)); midBar.position.y = railH * 0.58;
        eg.add(curb, topBar, midBar);

        const bars = Math.max(4, Math.round(len * 2.4));
        for (let i = 0; i < bars; i++) {
          const px = -len / 2 + 0.15 + i * ((len - 0.3) / (bars - 1));
          const isPost = (i === 0 || i === bars - 1 || i % 6 === 0);
          const bar = new THREE.Mesh(bx(isPost ? 0.06 : 0.025, railH, isPost ? 0.06 : 0.025), M(isPost ? 0x1e293b : 0x64748b));
          bar.position.set(px, railH / 2, 0);
          eg.add(bar);
        }
        eg.position.set(x, roofY, z);
        eg.rotation.y = rotY;
        rg.add(eg);
      };

      const wLen = xMax - xMin;
      const dLen = zMax - zMin;
      addEdge(wLen, 0, zMax, 0);
      addEdge(wLen, 0, zMin, 0);
      addEdge(dLen, xMax, (zMin + zMax) / 2, Math.PI / 2);
      addEdge(dLen - 3.9, xMin, zMax - (dLen - 3.9) / 2, Math.PI / 2);

      scene.add(rg);
    })();

    /* Left Staircase Tower (B1–Roof, X = -10.2) */
    const stairGroup = new THREE.Group();
    stairGroup.position.set(-10.2, 0, -1.9);
    const stairLights = [];
    (function buildStaircase() {
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const backW = new THREE.Mesh(bx(2.6, 18.9, 0.12), M(0xcbd5e1)); backW.position.set(0, 7.80, -2.05);
      stairGroup.add(backW);

      // Basement B1 to 1st Floor Podium Flight (Y = -1.65 to +1.05)
      const b1Land = new THREE.Mesh(bx(2.4, 0.12, 1.3), M(0x475569));
      b1Land.position.set(0, -1.59, 1.35);
      const b1Mid = new THREE.Mesh(bx(2.4, 0.12, 1.1), M(0x475569));
      b1Mid.position.set(0, -0.30, -1.45);
      stairGroup.add(b1Land, b1Mid);
      for (let s = 0; s < 7; s++) {
        const sy = -1.65 + (s + 1) * (1.35 / 7);
        const sz = 0.7 - s * (1.8 / 7);
        const st = new THREE.Mesh(bx(1.0, 0.14, 0.30), M(0x94a3b8));
        st.position.set(-0.55, sy - 0.07, sz);
        stairGroup.add(st);
      }
      for (let s = 0; s < 7; s++) {
        const sy = -0.30 + (s + 1) * (1.35 / 7);
        const sz = -0.9 + s * (1.8 / 7);
        const st = new THREE.Mesh(bx(1.0, 0.14, 0.30), M(0x94a3b8));
        st.position.set(0.55, sy - 0.07, sz);
        stairGroup.add(st);
      }

      for (let f = 0; f < 5; f++) {
        const baseY = f * 2.7 + 1.05;
        const land = new THREE.Mesh(bx(2.4, 0.12, 1.3), M(0x64748b));
        land.position.set(0, baseY + 0.02, 1.35);
        stairGroup.add(land);

        const midLand = new THREE.Mesh(bx(2.4, 0.12, 1.1), M(0x64748b));
        midLand.position.set(0, baseY + 1.35, -1.45);
        stairGroup.add(midLand);

        const steps1 = 7;
        for (let s = 0; s < steps1; s++) {
          const sy = baseY + (s + 1) * (1.35 / steps1);
          const sz = 0.7 - s * (1.8 / steps1);
          const step = new THREE.Mesh(bx(1.0, 0.14, 0.30), M(0x94a3b8));
          step.position.set(-0.55, sy - 0.07, sz);
          stairGroup.add(step);
        }
        const rail1 = new THREE.Mesh(bx(0.05, 0.05, 2.2), M(0x1e293b));
        rail1.position.set(-0.08, baseY + 1.1, -0.2); rail1.rotation.x = 0.62;
        stairGroup.add(rail1);

        for (let s = 0; s < steps1; s++) {
          const sy = baseY + 1.35 + (s + 1) * (1.35 / steps1);
          const sz = -0.9 + s * (1.8 / steps1);
          const step = new THREE.Mesh(bx(1.0, 0.14, 0.30), M(0x94a3b8));
          step.position.set(0.55, sy - 0.07, sz);
          stairGroup.add(step);
        }
        const rail2 = new THREE.Mesh(bx(0.05, 0.05, 2.2), M(0x1e293b));
        rail2.position.set(0.08, baseY + 2.45, -0.2); rail2.rotation.x = -0.62;
        stairGroup.add(rail2);

        const fixture = new THREE.Mesh(bx(0.45, 0.08, 0.16), M(0x334155));
        fixture.position.set(0, baseY + 2.35, 1.85);
        const bulbMat = M(0xfef08a, 0xf59e0b);
        const bulb = new THREE.Mesh(bx(0.36, 0.05, 0.12), bulbMat);
        bulb.position.set(0, baseY + 2.30, 1.85);
        stairLights.push(bulbMat);
        stairGroup.add(fixture, bulb);
      }

      const roofLand = new THREE.Mesh(bx(2.4, 0.14, 1.5), M(0x64748b));
      roofLand.position.set(0, 5 * 2.7 + 1.07, 1.35);
      const stairHeadRoof = new THREE.Mesh(bx(2.7, 0.14, 4.3), M(0x94a3b8));
      stairHeadRoof.position.set(0, 17.25, 0);
      stairGroup.add(roofLand, stairHeadRoof);
    })();
    scene.add(stairGroup);

    /* Right Elevator / Lift Shaft (B1–F5, X = +10.1) */
    const liftShaftGroup = new THREE.Group();
    liftShaftGroup.position.set(10.1, 0, -1.9);
    let liftCabin, liftDoorL, liftDoorR, liftWallFanBlades, liftCabinLightMat;

    (function buildElevator() {
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const cy = (r, h) => new THREE.CylinderGeometry(r, r, h, 12);

      const railMat = M(0x334155);
      [[-1.12, -1.18], [1.12, -1.18], [-1.12, 1.18], [1.12, 1.18]].forEach(([rx, rz]) => {
        const rail = new THREE.Mesh(bx(0.10, 17.2, 0.10), railMat);
        rail.position.set(rx, 6.45, rz);
        liftShaftGroup.add(rail);
      });

      const machRoom = new THREE.Mesh(bx(2.4, 0.85, 2.5), M(0x1e293b));
      machRoom.position.set(0, 14.95, 0);
      const motorDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.75, 16), M(0x0f766e));
      motorDrum.rotation.z = Math.PI / 2; motorDrum.position.set(0, 14.95, 0.3);
      liftShaftGroup.add(machRoom, motorDrum);

      [-0.25, 0.25].forEach(cx => {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 17.2, 6), M(0x94a3b8));
        cable.position.set(cx, 6.45, -0.3);
        liftShaftGroup.add(cable);
      });

      for (let f = -1; f < 5; f++) {
        const panel = new THREE.Mesh(bx(0.14, 0.32, 0.06), M(0x1e293b));
        panel.position.set(-1.12, f * 2.7 + 2.20, 1.24);
        const btnUp = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), M(0x22c55e, 0x16a34a));
        btnUp.position.set(-1.12, f * 2.7 + 2.26, 1.28);
        const btnDn = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), M(0xf59e0b, 0xd97706));
        btnDn.position.set(-1.12, f * 2.7 + 2.14, 1.28);
        liftShaftGroup.add(panel, btnUp, btnDn);
      }

      liftCabin = new THREE.Group();
      const cFloor = new THREE.Mesh(bx(2.05, 0.12, 2.15), M(0x1e293b)); cFloor.position.y = 0.06;
      const cRoof = new THREE.Mesh(bx(2.05, 0.12, 2.15), M(0x334155)); cRoof.position.y = 2.28;
      const glassMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.35 });
      const cBack = new THREE.Mesh(bx(2.0, 2.15, 0.08), M(0x475569)); cBack.position.set(0, 1.18, -1.02);
      const cLeft = new THREE.Mesh(bx(0.08, 2.15, 2.05), glassMat); cLeft.position.set(-0.98, 1.18, 0);
      const cRight = new THREE.Mesh(bx(0.08, 2.15, 2.05), glassMat); cRight.position.set(0.98, 1.18, 0);

      liftCabinLightMat = M(0xfef9c3, 0xfde047);
      const cLight = new THREE.Mesh(bx(0.85, 0.05, 0.85), liftCabinLightMat);
      cLight.position.set(0, 2.20, 0);

      const fanHousing = new THREE.Group();
      fanHousing.position.set(0, 1.68, -0.92);
      const fanCage = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16), M(0x1e293b));
      fanCage.rotation.x = Math.PI / 2;
      liftWallFanBlades = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(bx(0.06, 0.36, 0.015), M(0x38bdf8));
        b.rotation.z = i * (Math.PI / 2);
        liftWallFanBlades.add(b);
      }
      liftWallFanBlades.position.z = 0.05;
      fanHousing.add(fanCage, liftWallFanBlades);

      const inPanel = new THREE.Mesh(bx(0.06, 0.55, 0.22), M(0x0f172a));
      inPanel.position.set(0.91, 1.15, 0.55);

      const liftCamGroup = new THREE.Group();
      const lcBase = new THREE.Mesh(cy(0.075, 0.05), M(0xf8fafc));
      const lcDome = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 10), M(0x0f172a));
      lcDome.position.y = -0.025;
      const lcLed = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), M(0xef4444, 0xef4444));
      lcLed.position.set(0.03, -0.03, 0.045);
      liftCamGroup.add(lcBase, lcDome, lcLed);
      liftCamGroup.position.set(-0.82, 2.18, -0.82);

      cLight.userData.dev = 'l_light';
      fanCage.userData.dev = 'l_fan';
      liftWallFanBlades.children.forEach(b => { b.userData.dev = 'l_fan'; });
      lcBase.userData.dev = 'l_cctv';
      lcDome.userData.dev = 'l_cctv';
      motorDrum.userData.dev = 'l_motor';

      const doorMat = new THREE.MeshLambertMaterial({ color: 0x0f766e, transparent: true, opacity: 0.78 });
      liftDoorL = new THREE.Mesh(bx(0.96, 2.12, 0.06), doorMat);
      liftDoorL.position.set(-0.48, 1.16, 1.02);
      liftDoorR = new THREE.Mesh(bx(0.96, 2.12, 0.06), doorMat);
      liftDoorR.position.set(0.48, 1.16, 1.02);

      liftCabin.add(cFloor, cRoof, cBack, cLeft, cRight, cLight, fanHousing, inPanel, liftCamGroup, liftDoorL, liftDoorR);
      liftCabin.position.set(0, lift.y, 0);
      liftShaftGroup.add(liftCabin);

      liftCabin.userData.devRefs = {
        l_light: cLight,
        l_fan: fanHousing,
        l_cctv: liftCamGroup,
        l_motor: motorDrum
      };
    })();
    scene.add(liftShaftGroup);

    /* Exterior CCTV Cameras */
    const exteriorCctvLeds = [];
    let roofCctvUnit = null;
    (function buildExteriorSecurityCameras() {
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const cy = (r, h) => new THREE.CylinderGeometry(r, r, h, 12);

      const makeCameraUnit = (x, y, z, yaw, pitch, keyToCheck, devTag) => {
        const cg = new THREE.Group();
        const bracket = new THREE.Mesh(bx(0.10, 0.14, 0.06), M(0xe2e8f0));
        const arm = new THREE.Mesh(cy(0.018, 0.18), M(0x94a3b8));
        arm.rotation.x = Math.PI / 2; arm.position.z = 0.09;
        const head = new THREE.Group();
        const body = new THREE.Mesh(bx(0.14, 0.12, 0.26), M(0xf8fafc));
        const hood = new THREE.Mesh(bx(0.15, 0.025, 0.29), M(0xcbd5e1)); hood.position.y = 0.065;
        const lens = new THREE.Mesh(cy(0.042, 0.04), M(0x0f172a)); lens.rotation.x = Math.PI / 2; lens.position.z = 0.135;
        const ledMat = M(0xef4444, 0xef4444);
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), ledMat);
        led.position.set(0.04, 0.025, 0.14);
        if (devTag) {
          bracket.userData.dev = devTag;
          body.userData.dev = devTag;
          hood.userData.dev = devTag;
          lens.userData.dev = devTag;
        }
        head.add(body, hood, lens, led);
        head.position.set(0, -0.02, 0.20);
        head.rotation.set(pitch, yaw, 0);
        cg.add(bracket, arm, head);
        cg.position.set(x, y, z);
        scene.add(cg);
        exteriorCctvLeds.push({ mat: ledMat, key: keyToCheck });
        return cg;
      };

      makeCameraUnit(-7.6, 3.73, 2.10,  0.42, 0.36, K(gateSecurityRoom, 'gate_cctv'));
      makeCameraUnit( 7.6, 3.73, 2.10, -0.42, 0.36, K(gateSecurityRoom, 'gate_cctv'));
      roofCctvUnit = makeCameraUnit(-8.85, 16.70, -0.85, 1.48, 0.34, K(roofRoom, 'roof_cctv'), 'roof_cctv');
    })();

    const roomM = [];
    rooms.forEach(r => {
      r.mat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: .19, depthWrite: false });
      const h = r.h || (r.isWashroom ? 2.32 : 2.4);
      const m = new THREE.Mesh(new THREE.BoxGeometry(r.w, h, r.d), r.mat);
      m.position.copy(r.pos); m.userData.room = r;
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: r.isWashroom ? 0x0284c7 : (r.isGym || r.isRoof || r.isSuperShop) ? 0x0f766e : (r.isPumpRoom || r.isGateZone) ? 0x0369a1 : 0x64748b })));
      const lblText = r.isParking ? 'BASEMENT PARKING (B1)'
        : r.isSuperShop ? 'SUPER SHOP 101'
        : r.isGateZone ? 'GATE CCTVs (2x)'
        : r.isRoof ? 'ROOF & CCTV'
        : r.isPumpRoom ? 'PUMP ROOM (1.5 HP)'
        : r.isGym ? 'GYM 501 (6-ROOM)'
        : r.isStair ? 'STAIRS (B1–ROOF)'
        : r.isLift ? 'ELEVATOR LIFT (B1–F5)'
        : r.isWashroom ? 'BATH ' + r.name.slice(9)
        : r.name.slice(5);
      const sp = label(lblText, (r.isStair || r.isLift || r.isGym || r.isRoof || r.isSuperShop) ? '#0f766e' : (r.isWashroom || r.isPumpRoom || r.isGateZone) ? '#0369a1' : '#1e293b');
      sp.position.set(0, (r.isStair || r.isLift) ? (h / 2 + 0.35) : r.isWashroom ? 0.65 : r.isPumpRoom ? 1.45 : (r.isRoof || r.isGateZone) ? 0.65 : r.isParking ? 0.15 : -0.75, r.d / 2 + 0.08);
      if (r.isWashroom || r.isPumpRoom || r.isGateZone) sp.scale.set(1.35, .38, 1);
      m.add(sp); r.sp = sp;
      if (r.isWashroom) m.visible = false;
      scene.add(m); roomM.push(m);
    });

    /* Attached Washroom Wall Shells & Front Balconies */
    const washShells = [];
    const balconyVisuals = [];

    rooms.filter(r => r.isWashroom).forEach(wr => {
      const wg = new THREE.Group();
      const baseY = wr.f * 2.7 + 1.05;
      const wallMat = new THREE.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45 });
      const frontW = new THREE.Mesh(new THREE.BoxGeometry(wr.w, 2.32, 0.06), wallMat);
      frontW.position.set(wr.pos.x, baseY + 1.16, wr.pos.z + wr.d / 2);
      const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.32, wr.d), wallMat);
      sideW.position.set(wr.pos.x - wr.w / 2, baseY + 1.16, wr.pos.z);
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.02, 0.08), new THREE.MeshLambertMaterial({ color: 0x0369a1 }));
      doorFrame.position.set(wr.pos.x - 0.15, baseY + 1.01, wr.pos.z + wr.d / 2);
      wg.add(frontW, sideW, doorFrame);
      wg.visible = false;
      scene.add(wg);
      washShells.push({ washId: wr.id, parentBackId: wr.parentBackId, group: wg });
    });

    balconies.forEach(b => {
      const bg = new THREE.Group();
      const baseY = b.f * 2.7 + 1.05;
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);

      const slab = new THREE.Mesh(bx(b.w, 0.14, 1.8), M(0xcbd5e1));
      slab.position.set(b.pos.x, baseY - 0.07, 2.8);
      const roofSlab = new THREE.Mesh(bx(b.w, 0.14, 1.8), M(0x94a3b8));
      roofSlab.position.set(b.pos.x, baseY + 2.63, 2.8);
      bg.add(slab, roofSlab);

      const railH = 0.88;
      const topRail = new THREE.Mesh(bx(b.w, 0.06, 0.08), M(0x334155));
      topRail.position.set(b.pos.x, baseY + railH, 3.66);
      bg.add(topRail);

      const numBars = Math.max(8, Math.round(b.w * 2.5));
      for (let i = 0; i < numBars; i++) {
        const bxPos = b.pos.x - b.w / 2 + 0.2 + i * ((b.w - 0.4) / (numBars - 1));
        const bar = new THREE.Mesh(bx(0.035, railH, 0.035), M(0x64748b));
        bar.position.set(bxPos, baseY + railH / 2, 3.66);
        bg.add(bar);
      }

      const potOffsets = b.pots === 4 ? [-3.8, -1.3, 1.3, 3.8] : b.pots === 2 ? [-0.75, 0.75] : [0];
      potOffsets.forEach((po, idx) => {
        const potGroup = new THREE.Group();
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.22, 12), M(0xc2410c));
        pot.position.y = 0.11;
        const foliage = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), M(0x16a34a));
        foliage.position.y = 0.32;
        const flower = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), M(b.flowerColor, b.flowerColor));
        flower.position.set(idx % 2 === 0 ? 0.08 : -0.08, 0.43, 0.10);
        potGroup.add(pot, foliage, flower);
        potGroup.position.set(b.pos.x + po, baseY, 3.35);
        bg.add(potGroup);
      });

      const lightOffsets = b.w > 6 ? [-3.0, 0, 3.0] : [0];
      const bLightMat = M(0xfef9c3, 0xfacc15);
      lightOffsets.forEach(lo => {
        const lightMount = new THREE.Mesh(bx(0.22, 0.05, 0.14), M(0x334155));
        lightMount.position.set(b.pos.x + lo, baseY + 2.52, 2.85);
        const bBulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), bLightMat);
        bBulb.position.set(b.pos.x + lo, baseY + 2.44, 2.85);
        bg.add(lightMount, bBulb);
      });
      scene.add(bg);
      balconyVisuals.push({ f: b.f, midRoomId: b.midRoomId, group: bg, lightMat: bLightMat });
    });

    /* Floor Slabs spanning Full 5-Room Width & Middle+Back Depth (Half-Sunken B1 + Elevated F1–F5) */
    for (let f = -1; f <= 5; f++) {
      const slabY = f === -1 ? 1.05 : f * 2.7 + 1.05;
      const s = new THREE.Mesh(
        new THREE.BoxGeometry(17.5, .14, 8.2),
        new THREE.MeshLambertMaterial({ color: f === -1 ? 0x334155 : 0x94a3b8, transparent: true, opacity: f === -1 ? .45 : .48, depthWrite: false })
      );
      s.position.set(0, slabY - .07, -1.95);
      scene.add(s);
    }

    /* =========================================================================
       VISIBLE HALF-SUNKEN BASEMENT B1 RAMP & SEPARATE ELEVATED SHOP STAIRS
       ========================================================================= */
    (function buildUndergroundParkingAndSlopes() {
      const ugG = new THREE.Group();
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);

      // Street-level concrete compound apron (Y = -0.14m) with clean open cutouts ONLY over the 2 outer Car Ramps
      const plazaMat = M(0x334155);
      const leftApron = new THREE.Mesh(bx(6.45, 0.08, 16.1), plazaMat);
      leftApron.position.set(-9.775, -0.14, -0.55);
      const rightApron = new THREE.Mesh(bx(7.05, 0.08, 16.1), plazaMat);
      rightApron.position.set(10.075, -0.14, -0.55);
      const backApron = new THREE.Mesh(bx(13.1, 0.08, 2.55), plazaMat);
      backApron.position.set(0.0, -0.14, -7.325);
      const centerPlaza = new THREE.Mesh(bx(7.7, 0.08, 5.55), plazaMat);
      centerPlaza.position.set(0.0, -0.14, 4.725);
      ugG.add(leftApron, rightApron, backApron, centerPlaza);

      // Half-Sunken Basement B1 Floor & Retaining Walls (Floor at Y = -1.65m, Ceiling/Shop Deck at Y = +1.05m)
      // Because B1 ceiling (+1.05m) is 1.19m above street level (-0.14m), the front basement tunnel mouth & cars are clearly visible!
      const ugFloor = new THREE.Mesh(bx(17.6, 0.16, 13.55), M(0x1e293b));
      ugFloor.position.set(0, -1.65, 0.725);
      const backW = new THREE.Mesh(bx(17.6, 2.70, 0.16), M(0x334155));
      backW.position.set(0, -0.30, -6.05);
      const leftW = new THREE.Mesh(bx(0.16, 2.70, 13.55), M(0x334155));
      leftW.position.set(-8.75, -0.30, 0.725);
      const rightW = new THREE.Mesh(bx(0.16, 2.70, 13.55), M(0x334155));
      rightW.position.set(8.75, -0.30, 0.725);
      ugG.add(ugFloor, backW, leftW, rightW);

      // Basement Interior Traffic Lane Markings, Wheel Stoppers, Fire Safety & Ventilation Fans
      const driveLane = new THREE.Mesh(bx(14.8, 0.02, 2.3), M(0x0f172a));
      driveLane.position.set(0, -1.56, 0.85);
      ugG.add(driveLane);
      for (let lx = -5.5; lx <= 5.5; lx += 2.2) {
        const dash = new THREE.Mesh(bx(1.1, 0.03, 0.10), M(0xfacc15, 0x854d0e));
        dash.position.set(lx, -1.55, 0.85);
        ugG.add(dash);
      }
      // Parking Bay Wheel Stoppers & Fire Extinguisher Pillars
      [-6.2, -3.1, 0.0, 3.1, 6.2].forEach(bxPos => {
        const stopper = new THREE.Mesh(bx(1.35, 0.10, 0.16), M(0xfacc15));
        stopper.position.set(bxPos, -1.52, -4.85);
        ugG.add(stopper);
      });
      [-7.5, -2.5, 2.5, 7.5].forEach(px => {
        const col = new THREE.Mesh(bx(0.32, 2.55, 0.32), M(0x64748b));
        col.position.set(px, -0.35, -1.8);
        const stripe = new THREE.Mesh(bx(0.34, 0.45, 0.34), M(0xfacc15));
        stripe.position.set(px, -1.25, -1.8);
        const fireBox = new THREE.Mesh(bx(0.18, 0.42, 0.12), M(0xdc2626));
        fireBox.position.set(px, -0.65, -1.62);
        ugG.add(col, stripe, fireBox);
      });

      // Front Basement Retaining Wall under the Elevated Super Shop (Z = +2.15) with 2 Open Tunnel Portals + Overhead Clearance Bars!
      const portalWallL = new THREE.Mesh(bx(2.20, 1.20, 0.22), M(0x475569));
      portalWallL.position.set(-7.65, 0.45, 2.15);
      const portalWallC = new THREE.Mesh(bx(7.70, 1.20, 0.22), M(0x475569));
      portalWallC.position.set(0.0, 0.45, 2.15);
      const portalWallR = new THREE.Mesh(bx(2.20, 1.20, 0.22), M(0x475569));
      portalWallR.position.set(7.65, 0.45, 2.15);
      ugG.add(portalWallL, portalWallC, portalWallR);

      // Overhead Clearance Height Limiter Bars (2.2m MAX) across Entry & Exit Tunnel Mouths
      [-5.2, 5.2].forEach((rx, idx) => {
        const bar = new THREE.Mesh(bx(2.45, 0.14, 0.14), M(0xfacc15));
        bar.position.set(rx, 0.88, 2.22);
        const band = new THREE.Mesh(bx(2.47, 0.05, 0.15), M(0x0f172a));
        band.position.set(rx, 0.88, 2.22);
        const tunnelGlow = new THREE.Mesh(bx(2.2, 0.04, 0.12), M(0xfef08a, idx === 0 ? 0x22c55e : 0xef4444));
        tunnelGlow.position.set(rx, 0.78, 2.15);
        ugG.add(bar, band, tunnelGlow);
      });

      // Solid Architectural Concrete Ramp Wedges + Full-Depth Side Retaining Walls (No Floating Planks!)
      const rampRun = 5.55;
      const rampDrop = 1.44;
      const rampLen = Math.hypot(rampRun, rampDrop);
      const rampAngle = Math.atan2(rampDrop, rampRun);
      // Ramp climbs from the basement floor (Z = +1.95) UP to the street (Z = +7.50), so surface meshes must tilt by a NEGATIVE X-rotation
      // (a positive value tilts the opposite way and makes the deck/ribs/lines cross the concrete wedge slope).
      const rampTilt = -rampAngle;

      // Solid wedge geometry filling the space underneath each sloped ramp down to Y = -1.65m
      const wedgeShape = new THREE.Shape();
      wedgeShape.moveTo(0, 0);
      wedgeShape.lineTo(rampRun, 0);
      wedgeShape.lineTo(rampRun, rampDrop);
      wedgeShape.closePath();
      const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, { depth: 2.46, bevelEnabled: false });
      wedgeGeo.rotateY(-Math.PI / 2); // +X becomes +Z (towards front gate Z = +7.5)

      const buildSolidRamp = (xCenter, isEntry) => {
        const rg = new THREE.Group();
        const stripeCol = isEntry ? 0x22c55e : 0xef4444;
        const stripeEm = isEntry ? 0x16a34a : 0xdc2626;

        // 1. Solid concrete ramp foundation wedge (from Y = -1.58 at Z = +1.95 up to Y = -0.14 at Z = +7.50)
        const wedge = new THREE.Mesh(wedgeGeo, M(0x334155));
        wedge.position.set(xCenter + 1.23, -1.58, 1.95);
        rg.add(wedge);

        // 2. Non-slip ribbed asphalt driving deck + center directional lane line
        const deck = new THREE.Mesh(bx(2.46, 0.08, rampLen), M(0x475569));
        deck.position.set(xCenter, -0.84, 4.725);
        deck.rotation.x = rampTilt;

        const centerStripe = new THREE.Mesh(bx(0.14, 0.03, rampLen * 0.94), M(stripeCol, stripeEm));
        centerStripe.position.set(xCenter, -0.79, 4.725);
        centerStripe.rotation.x = rampTilt;
        rg.add(deck, centerStripe);

        // 3. Grooved traction ribs & directional chevrons along the slope
        for (let i = 1; i <= 7; i++) {
          const t = i / 8;
          const rz = 1.95 + t * rampRun;
          const ry = -1.58 + t * rampDrop + 0.045;
          const rib = new THREE.Mesh(bx(2.1, 0.025, 0.12), M(0x1e293b));
          rib.position.set(xCenter, ry, rz);
          rib.rotation.x = rampTilt;
          rg.add(rib);
        }

        // 4. Full-height concrete retaining side walls (Left & Right of ramp) + safety handrails + LED wall strips
        [-1.33, 1.33].forEach(dx => {
          const sideWall = new THREE.Mesh(bx(0.22, 2.25, 5.65), M(0x64748b));
          sideWall.position.set(xCenter + dx, -0.52, 4.725);
          const hazardBase = new THREE.Mesh(bx(0.24, 0.18, 5.65), M(0xfacc15));
          hazardBase.position.set(xCenter + dx, -0.05, 4.725);
          const ledStrip = new THREE.Mesh(bx(0.05, 0.05, rampLen * 0.92), M(0xfef08a, stripeEm));
          ledStrip.position.set(xCenter + dx * 0.88, -0.45, 4.725);
          ledStrip.rotation.x = rampTilt;
          const topRail = new THREE.Mesh(bx(0.06, 0.06, 5.65), M(0x0f172a));
          topRail.position.set(xCenter + dx, 0.78, 4.725);
          rg.add(sideWall, hazardBase, ledStrip, topRail);
        });

        // 5. Smooth Basement Floor Transition Apron & Turning Guide Arrows at the foot of the ramp (Z = +1.95)
        const apron = new THREE.Mesh(bx(2.46, 0.04, 1.15), M(0x475569));
        apron.position.set(xCenter, -1.56, 1.45);
        const turnArrow = new THREE.Mesh(bx(0.18, 0.03, 0.95), M(stripeCol, stripeEm));
        turnArrow.position.set(xCenter, -1.54, 1.45);
        rg.add(apron, turnArrow);

        return rg;
      };

      // Build Left Car Entry Ramp (X = -5.2) & Right Car Exit Ramp (X = +5.2)
      ugG.add(buildSolidRamp(-5.2, true));
      ugG.add(buildSolidRamp(5.2, false));

      const entryLbl = label('BASEMENT ENTRY RAMP ▼', '#16a34a');
      entryLbl.position.set(-5.2, 1.38, 2.35);
      entryLbl.scale.set(1.85, 0.46, 1);

      const exitLbl = label('BASEMENT EXIT RAMP ▲', '#dc2626');
      exitLbl.position.set(5.2, 1.38, 2.35);
      exitLbl.scale.set(1.85, 0.46, 1);

      // Wide Central Pedestrian Staircase (8 Steps) leading UP from Street Plaza (Y = -0.14) to Elevated 1st-Floor Super Shop (Y = +1.05)
      const stairSteps = 8;
      const stepRise = 1.19 / stairSteps;
      const stepRun = 1.95 / stairSteps;
      for (let s = 0; s < stairSteps; s++) {
        const sy = -0.14 + (s + 1) * stepRise;
        const sz = 4.10 - s * stepRun;
        const tread = new THREE.Mesh(bx(5.6, stepRise, stepRun + 0.04), M(s % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1));
        tread.position.set(0.0, sy - stepRise / 2, sz);
        const riserStripe = new THREE.Mesh(bx(5.6, 0.035, 0.02), M(0xdc2626));
        riserStripe.position.set(0.0, sy - 0.03, sz + stepRun / 2 + 0.01);
        ugG.add(tread, riserStripe);
      }
      // Top Landing Veranda outside Super Shop Entrance (Y = +1.05, Z = +2.15 to +2.85)
      const shopLanding = new THREE.Mesh(bx(7.4, 0.14, 0.85), M(0x94a3b8));
      shopLanding.position.set(0.0, 0.98, 2.45);
      const centerHandrail = new THREE.Mesh(bx(0.08, 0.85, 2.1), M(0x1e293b));
      centerHandrail.position.set(0.0, 0.85, 3.15);
      centerHandrail.rotation.x = 0.54;
      const shopStairLbl = label('SUPER SHOP STAIRS 🚶⬆', '#0284c7');
      shopStairLbl.position.set(0.0, 1.75, 2.65);
      shopStairLbl.scale.set(1.85, 0.45, 1);

      // Dedicated Ground-Level Pedestrian Walkways from Public Entry/Exit Gates to the Foot of the Shop Stairs
      const pedEntryPath = new THREE.Mesh(bx(1.35, 0.04, 3.4), M(0x0284c7, 0x0369a1));
      pedEntryPath.position.set(-1.15, -0.08, 5.8);
      const pedExitPath = new THREE.Mesh(bx(1.35, 0.04, 3.4), M(0xd97706, 0xb45309));
      pedExitPath.position.set(1.15, -0.08, 5.8);

      ugG.add(entryLbl, exitLbl, shopLanding, centerHandrail, shopStairLbl, pedEntryPath, pedExitPath);
      scene.add(ugG);
    })();

    /* 4 Dedicated Non-Crossing Gates on Front Boundary Wall */
    function buildGateArch(xPos, zPos, width, height, text, badgeColor) {
      const gg = new THREE.Group();
      const postMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
      const stripeMat = new THREE.MeshLambertMaterial({ color: badgeColor });
      const halfW = width / 2;
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(.24, height, .24), postMat); p1.position.set(-halfW, height / 2, 0);
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(.24, height, .24), postMat); p2.position.set(halfW, height / 2, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 0.36, .36, .28), stripeMat); beam.position.set(0, height + 0.06, 0);
      const lane = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, .02, 2.2), new THREE.MeshBasicMaterial({ color: badgeColor, transparent: true, opacity: .35 }));
      lane.position.set(0, -.08, 0.3);
      const lbl = label(text, badgeColor);
      lbl.position.set(0, height + 0.48, 0);
      lbl.scale.set(width > 2.2 ? 1.95 : 1.55, 0.46, 1);
      gg.add(p1, p2, beam, lane, lbl);
      gg.position.set(xPos, 0, zPos);
      scene.add(gg);
    }
    buildGateArch(-5.2, 7.5, 2.9, 2.35, 'CAR ENTRY 🚗▼', '#16a34a');
    buildGateArch(-1.15, 7.5, 1.55, 2.15, 'PUBLIC ENTRY 🚶⬆', '#0284c7');
    buildGateArch(1.15, 7.5, 1.55, 2.15, 'PUBLIC EXIT 🚶⬇', '#d97706');
    buildGateArch(5.2, 7.5, 2.9, 2.35, 'CAR EXIT 🚗▲', '#dc2626');

    /* Compound Boundary Wall, Front & Right Roads, and Roadside Trees */
    (function buildCompoundRoadsAndTrees() {
      const envG = new THREE.Group();
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const cy = (rTop, rBot, h) => new THREE.CylinderGeometry(rTop, rBot, h, 12);

      // Perimeter green lawn outside the basement footprint (so no green grass slices through Basement B1!)
      const lawnMat = M(0x4d7c0f);
      const frontLawn = new THREE.Mesh(bx(56, 0.04, 17.0), lawnMat);
      frontLawn.position.set(3.5, -0.19, 16.0);
      const backLawn = new THREE.Mesh(bx(56, 0.04, 15.5), lawnMat);
      backLawn.position.set(3.5, -0.19, -13.8);
      const leftLawn = new THREE.Mesh(bx(15.7, 0.04, 13.6), lawnMat);
      leftLawn.position.set(-16.65, -0.19, 0.7);
      const rightLawn = new THREE.Mesh(bx(22.7, 0.04, 13.6), lawnMat);
      rightLawn.position.set(20.15, -0.19, 0.7);
      envG.add(frontLawn, backLawn, leftLawn, rightLawn);

      const roadMat = M(0x1e293b);
      const curbMat = M(0x94a3b8);
      const dashMat = M(0xfacc15, 0x854d0e);

      const frontRoad = new THREE.Mesh(bx(52, 0.05, 4.4), roadMat);
      frontRoad.position.set(3.5, -0.16, 10.4);
      const frontSidewalk = new THREE.Mesh(bx(46, 0.08, 1.2), curbMat);
      frontSidewalk.position.set(1.5, -0.14, 8.0);
      envG.add(frontRoad, frontSidewalk);

      for (let dx = -19; dx <= 22; dx += 2.6) {
        const dash = new THREE.Mesh(bx(1.3, 0.06, 0.14), dashMat);
        dash.position.set(dx, -0.15, 10.4);
        envG.add(dash);
      }

      const rightRoad = new THREE.Mesh(bx(4.4, 0.05, 38), roadMat);
      rightRoad.position.set(17.4, -0.16, -2.5);
      const rightSidewalk = new THREE.Mesh(bx(1.2, 0.08, 32), curbMat);
      rightSidewalk.position.set(14.8, -0.14, -4.0);
      envG.add(rightRoad, rightSidewalk);

      for (let dz = -19; dz <= 8; dz += 2.6) {
        const dash = new THREE.Mesh(bx(0.14, 0.06, 1.3), dashMat);
        dash.position.set(17.4, -0.15, dz);
        envG.add(dash);
      }

      [-5.2, 5.2].forEach(gx => {
        const apron = new THREE.Mesh(bx(2.9, 0.06, 3.0), roadMat);
        apron.position.set(gx, -0.15, 8.8);
        envG.add(apron);
      });
      [-1.15, 1.15].forEach(px => {
        const pedWalk = new THREE.Mesh(bx(1.4, 0.09, 2.8), M(0xe2e8f0));
        pedWalk.position.set(px, -0.13, 8.8);
        envG.add(pedWalk);
      });

      const wallH = 1.65;
      const wallMat = M(0xd6d3d1);
      const capMat = M(0x78716c);
      const addWallSeg = (w, d, x, z) => {
        const wMesh = new THREE.Mesh(bx(w, wallH, d), wallMat);
        wMesh.position.set(x, wallH / 2 - 0.15, z);
        const cap = new THREE.Mesh(bx(w + 0.08, 0.12, d + 0.08), capMat);
        cap.position.set(x, wallH - 0.09, z);
        envG.add(wMesh, cap);
      };

      addWallSeg(26.6, 0.28, 0.3, -8.6);
      addWallSeg(0.28, 16.1, -13.0, -0.55);
      addWallSeg(0.28, 16.1, 13.6, -0.55);
      addWallSeg(6.25, 0.28, -9.88, 7.5);
      addWallSeg(1.65, 0.28, -2.82, 7.5);
      addWallSeg(0.60, 0.28,  0.00, 7.5);
      addWallSeg(1.65, 0.28,  2.82, 7.5);
      addWallSeg(6.85, 0.28, 10.18, 7.5);

      const buildTree = (tx, tz, sc) => {
        const tg = new THREE.Group();
        const trunk = new THREE.Mesh(cy(0.14 * sc, 0.22 * sc, 1.6 * sc), M(0x78350f));
        trunk.position.y = 0.8 * sc - 0.15;
        const crown1 = new THREE.Mesh(new THREE.SphereGeometry(0.95 * sc, 12, 10), M(0x15803d));
        crown1.position.set(0, 2.05 * sc, 0);
        const crown2 = new THREE.Mesh(new THREE.SphereGeometry(0.75 * sc, 12, 10), M(0x22c55e));
        crown2.position.set(0.35 * sc, 2.45 * sc, 0.2 * sc);
        const crown3 = new THREE.Mesh(new THREE.SphereGeometry(0.70 * sc, 12, 10), M(0x16a34a));
        crown3.position.set(-0.35 * sc, 2.35 * sc, -0.2 * sc);
        tg.add(trunk, crown1, crown2, crown3);
        tg.position.set(tx, 0, tz);
        envG.add(tg);
      };

      [
        [-11.8, 13.3, 1.1], [-7.5, 13.3, 0.95], [-1.5, 13.3, 1.15],
        [2.5, 13.3, 1.0], [8.8, 13.3, 1.1], [13.5, 13.3, 1.05],
        [20.4, 7.5, 1.15], [20.4, 2.5, 1.0], [20.4, -2.5, 1.1],
        [20.4, -7.5, 0.95], [20.4, -12.5, 1.1],
        [-11.5, 5.8, 0.85], [12.0, 5.8, 0.85]
      ].forEach(([tx, tz, sc]) => buildTree(tx, tz, sc));

      scene.add(envG);
    })();

    /* 3D Parked Cars inside Underground Basement B1 (Visible through front light-well!) */
    function buildCarMesh(bodyColor) {
      const cg = new THREE.Group();
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const body = new THREE.Mesh(bx(1.45, .46, 2.85), M(bodyColor)); body.position.y = .42;
      const cabin = new THREE.Mesh(bx(1.28, .42, 1.55), M(0x1e293b)); cabin.position.set(0, .82, -.1);
      const roof = new THREE.Mesh(bx(1.24, .06, 1.48), M(bodyColor)); roof.position.set(0, 1.04, -.1);
      const hl1 = new THREE.Mesh(bx(.24, .12, .05), M(0xfef08a, 0xfef08a)); hl1.position.set(-.48, .45, 1.43);
      const hl2 = new THREE.Mesh(bx(.24, .12, .05), M(0xfef08a, 0xfef08a)); hl2.position.set(.48, .45, 1.43);
      const tl1 = new THREE.Mesh(bx(.24, .12, .05), M(0xef4444, 0x991b1b)); tl1.position.set(-.48, .45, -1.43);
      const tl2 = new THREE.Mesh(bx(.24, .12, .05), M(0xef4444, 0x991b1b)); tl2.position.set(.48, .45, -1.43);
      const wGeo = new THREE.CylinderGeometry(.26, .26, .18, 14), wMat = M(0x0f172a);
      [[-.74, .26, .92], [.74, .26, .92], [-.74, .26, -.92], [.74, .26, -.92]].forEach(([x, y, z]) => {
        const w = new THREE.Mesh(wGeo, wMat); w.rotation.z = Math.PI / 2; w.position.set(x, y, z); cg.add(w);
      });
      cg.add(body, cabin, roof, hl1, hl2, tl1, tl2);
      return cg;
    }
    const ambientCars = new THREE.Group();
    [
      [-6.2, -1.58, -4.1, 0x2563eb, 0], [-3.1, -1.58, -4.1, 0xe11d48, 0],
      [0.0, -1.58, -4.1, 0xf59e0b, 0], [3.1, -1.58, -4.1, 0x0d9488, 0],
      [6.2, -1.58, -4.1, 0x8b5cf6, 0], [-5.2, -1.58, -0.2, 0xf8fafc, 0],
      [0.0, -1.58, -0.2, 0x38bdf8, 0],  [5.2, -1.58, -0.2, 0x64748b, Math.PI]
    ].forEach(([x, y, z, col, rot]) => {
      const car = buildCarMesh(col); car.position.set(x, y, z); car.rotation.y = rot; ambientCars.add(car);
    });
    scene.add(ambientCars);

    const cG = new THREE.Color(0x22c55e), cA = new THREE.Color(0xf59e0b), cR = new THREE.Color(0xef4444);
    function paint() {
      rooms.forEach((r, idx) => {
        const f = Math.min(rw(r) / 3000, 1);
        r.mat.color.copy(f < .5 ? cG.clone().lerp(cA, f * 2) : cA.clone().lerp(cR, (f - .5) * 2));
        const washAllowed = !r.isWashroom || (sel && (sel.id === r.id || sel.id === r.parentBackId));
        if (roomM[idx]) roomM[idx].visible = washAllowed;
        r.sp.visible = washAllowed && sel !== r && (fl === 'all' || r.f === fl || r.isStair || r.isLift);
        if (r.isStair || r.isLift) {
          r.mat.opacity = (sel === r) ? 0.04 : 0.12;
        } else if (r.isRoof || r.isGateZone) {
          r.mat.opacity = (sel === r) ? 0.04 : (fl !== 'all' && r.f !== fl) ? 0.02 : 0.09;
        } else if (r.isWashroom) {
          r.mat.opacity = sel === r ? .04 : .26;
        } else {
          r.mat.opacity = sel === r ? .03 : (fl !== 'all' && r.f !== fl) ? .03 : .18;
        }
      });

      exteriorCctvLeds.forEach(item => {
        item.mat.emissive.set(!off[item.key] ? 0xef4444 : 0x000000);
      });

      washShells.forEach(ws => {
        ws.group.visible = !!(sel && (sel.id === ws.washId || sel.id === ws.parentBackId));
      });

      const h = (sm / 60) % 24;
      const defaultBalconyOn = (h >= 17.5 || h < 6.5);
      balconyVisuals.forEach(bv => {
        bv.group.visible = (fl === 'all' || fl === bv.f);
        const midRoom = rooms.find(r => r.id === bv.midRoomId);
        const isOn = midRoom ? !off[K(midRoom, 'b_light')] && defaultBalconyOn : defaultBalconyOn;
        bv.lightMat.emissive.set(isOn ? 0xfacc15 : 0x000000);
      });

      ambientCars.visible = (fl === 'all' || fl === -2);

      const stOn = !off[K(stairRoom, 's_light')];
      stairLights.forEach(m => m.emissive.set(stOn ? 0xf59e0b : 0x000000));

      const lLightOn = lift.serviceOn && !off[K(liftRoom, 'l_light')];
      if (liftCabinLightMat) liftCabinLightMat.emissive.set(lLightOn ? 0xfde047 : 0x000000);

      if (tankWaterMesh) {
        const pct = Math.max(0.05, waterSys.levelL / waterSys.capacityL);
        tankWaterMesh.scale.y = pct;
        tankWaterMesh.position.y = (5 * 2.7 + 1.40) + (1.75 * pct) / 2 + 0.04;
      }
    }

    /* =========================================================================
       5. REALISTIC ROOM FURNITURE, SUPER SHOP, GYM, BATHROOMS & 1.5 HP PUMP ROOM
       ========================================================================= */
    let dg = null, dobj = {}, bh = null;

    function buildFurniture(r) {
      const fg = new THREE.Group();
      const M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
      const add = (geo, mt, x, y, z) => { const q = new THREE.Mesh(geo, mt); q.position.set(x, y, z); fg.add(q); return q; };
      const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
      const cy = (rad, h) => new THREE.CylinderGeometry(rad, rad, h, 14);

      if (r.isParking) {
        add(bx(17.0, 0.02, 7.8), M(0x334155), 0, 0.01, 0);
        for (let i = -6.5; i <= 6.5; i += 2.6) add(bx(0.08, 0.03, 7.2), M(0xfacc15), i, 0.02, 0);
        [-7.5, -2.5, 2.5, 7.5].forEach(px => {
          add(bx(0.32, 2.56, 0.32), M(0x94a3b8), px, 1.28, -2.6);
          add(bx(0.32, 0.45, 0.32), M(0xfacc15), px, 0.25, -2.6);
        });
        return fg;
      }
      if (r.isSuperShop) {
        add(bx(17.0, 0.03, 7.8), M(0xf1f5f9), 0, 0.015, 0);
        const shelfColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0x8b5cf6, 0xec4899];
        [-5.4, -2.2, 1.0, 4.2].forEach((ax, aIdx) => {
          add(bx(0.55, 1.65, 3.4), M(0xe2e8f0), ax, 0.84, -1.6);
          for (let tier = 0; tier < 4; tier++) {
            const ty = 0.24 + tier * 0.40;
            add(bx(0.60, 0.04, 3.42), M(0x94a3b8), ax, ty, -1.6);
            for (let p = 0; p < 7; p++) {
              const pz = -3.0 + p * 0.46;
              const itemCol = shelfColors[(aIdx + tier + p) % shelfColors.length];
              add(bx(0.44, 0.24, 0.30), M(itemCol), ax, ty + 0.14, pz);
            }
          }
        });
        [2.2, 4.6, 7.0].forEach(cx => {
          add(bx(1.5, 0.82, 0.65), M(0x0f766e), cx, 0.42, 2.55);
          add(bx(0.32, 0.26, 0.24), M(0x1e293b), cx - 0.35, 0.96, 2.55);
        });
        [-6.6, -5.8, -5.0].forEach(tx => {
          add(bx(0.48, 0.42, 0.62), M(0x64748b), tx, 0.38, 2.45);
          add(bx(0.48, 0.04, 0.62), M(0x0284c7), tx, 0.60, 2.45);
        });
        return fg;
      }
      if (r.isStair || r.isLift) return fg;

      if (r.isPumpRoom) {
        add(bx(2.5, 0.04, 2.1), M(0x334155), 0, 0.02, 0);
        add(bx(1.1, 0.14, 0.8), M(0x64748b), -0.15, 0.08, 0.1);
        add(bx(0.75, 0.05, 0.75), M(0x1e293b), 0.75, 0.03, 0.45);
        add(bx(0.28, 0.34, 0.08), M(0xf8fafc), -0.95, 1.15, -0.98);
        add(bx(0.14, 0.16, 0.06), M(0x0f172a), -0.95, 1.15, -0.92);
        const cord = add(cy(0.015, 1.15), M(0x0f172a), -0.62, 0.78, -0.45);
        cord.rotation.z = -0.68; cord.rotation.x = 0.62;
        return fg;
      }

      if (r.isWashroom) {
        add(bx(1.42, 0.03, 1.22), M(0xe0f2fe), 0, 0.015, 0);
        add(bx(0.66, 0.04, 0.66), M(0xbae6fd), -0.35, 0.03, -0.25);

        const toiletG = new THREE.Group();
        const ped = new THREE.Mesh(cy(0.15, 0.36), M(0xffffff)); ped.position.set(0, 0.18, 0);
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.16, 16), M(0xffffff)); bowl.position.set(0, 0.38, 0.03);
        const seatRing = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 10, 18), M(0xe2e8f0));
        seatRing.rotation.x = Math.PI / 2; seatRing.position.set(0, 0.46, 0.03);
        const cistern = new THREE.Mesh(bx(0.36, 0.34, 0.15), M(0xffffff)); cistern.position.set(0, 0.62, -0.15);
        const flushBtn = new THREE.Mesh(cy(0.022, 0.02), M(0x94a3b8)); flushBtn.position.set(0, 0.80, -0.15);
        toiletG.add(ped, bowl, seatRing, cistern, flushBtn);
        toiletG.position.set(0.38, 0.02, 0.28);
        fg.add(toiletG);

        add(cy(0.016, 1.85), M(0x94a3b8), -0.35, 0.96, -0.54);
        const arm = add(cy(0.015, 0.32), M(0x94a3b8), -0.35, 1.88, -0.38); arm.rotation.x = Math.PI / 2;
        add(new THREE.CylinderGeometry(0.13, 0.11, 0.03, 16), M(0xe2e8f0), -0.35, 1.86, -0.22);
        add(bx(0.16, 0.08, 0.06), M(0x64748b), -0.35, 1.05, -0.52);
        const glassDiv = new THREE.Mesh(bx(0.02, 1.75, 0.62), new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28 }));
        glassDiv.position.set(-0.02, 0.90, -0.26);
        fg.add(glassDiv);

        add(bx(0.16, 0.68, 0.16), M(0xf8fafc), -0.45, 0.36, 0.32);
        add(bx(0.42, 0.12, 0.34), M(0xffffff), -0.45, 0.74, 0.32);
        add(cy(0.014, 0.12), M(0x94a3b8), -0.58, 0.84, 0.32);
        add(bx(0.03, 0.55, 0.42), M(0xbae6fd, 0x0284c7), -0.68, 1.32, 0.32);
        return fg;
      }

      if (r.isGym) {
        add(bx(10.0, 0.03, 7.5), M(0x1e293b), 0, 0.015, 0);
        [-2.8, 0, 2.8].forEach(mx => {
          add(bx(2.2, 1.65, 0.04), M(0xbae6fd, 0x0369a1), mx, 1.15, -3.80);
        });

        const rack = new THREE.Group();
        [[-0.65, -0.45], [0.65, -0.45], [-0.65, 0.45], [0.65, 0.45]].forEach(([px, pz]) => {
          const post = new THREE.Mesh(bx(0.07, 2.05, 0.07), M(0x0f172a)); post.position.set(px, 1.03, pz); rack.add(post);
        });
        const topCross = new THREE.Mesh(bx(1.38, 0.07, 0.07), M(0xef4444)); topCross.position.set(0, 2.02, -0.45);
        const bar = new THREE.Mesh(cy(0.018, 2.1), M(0xcbd5e1)); bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.28, 0.45);
        [-0.85, -0.78, 0.78, 0.85].forEach(wx => {
          const plate = new THREE.Mesh(cy(0.22, 0.04), M(0x111827)); plate.rotation.z = Math.PI / 2; plate.position.set(wx, 1.28, 0.45); rack.add(plate);
        });
        rack.add(topCross, bar);
        rack.position.set(-3.65, 0.03, -2.45);
        fg.add(rack);

        const bench = new THREE.Group();
        const bFrame = new THREE.Mesh(bx(0.32, 0.38, 1.25), M(0x334155)); bFrame.position.set(0, 0.19, 0);
        const bPad = new THREE.Mesh(bx(0.34, 0.08, 1.32), M(0xdc2626)); bPad.position.set(0, 0.42, 0);
        bench.add(bFrame, bPad);
        bench.position.set(-3.1, 0.03, 1.45);
        fg.add(bench);

        const dbRack = new THREE.Group();
        const dbBase = new THREE.Mesh(bx(1.55, 0.72, 0.42), M(0x1e293b)); dbBase.position.y = 0.36;
        dbRack.add(dbBase);
        for (let i = 0; i < 5; i++) {
          const dx = -0.58 + i * 0.29;
          const handle = new THREE.Mesh(cy(0.015, 0.24), M(0x94a3b8)); handle.rotation.x = Math.PI / 2; handle.position.set(dx, 0.76, 0);
          const bell1 = new THREE.Mesh(cy(0.075, 0.05), M(0x0f172a)); bell1.rotation.x = Math.PI / 2; bell1.position.set(dx, 0.76, 0.11);
          const bell2 = new THREE.Mesh(cy(0.075, 0.05), M(0x0f172a)); bell2.rotation.x = Math.PI / 2; bell2.position.set(dx, 0.76, -0.11);
          dbRack.add(handle, bell1, bell2);
        }
        dbRack.position.set(-3.8, 0.03, 2.75);
        fg.add(dbRack);

        const lat = new THREE.Group();
        const tower = new THREE.Mesh(bx(0.45, 2.05, 0.55), M(0x1e293b)); tower.position.set(0, 1.03, -0.35);
        const stack = new THREE.Mesh(bx(0.32, 1.25, 0.32), M(0x0f172a)); stack.position.set(0, 0.72, -0.35);
        const topArm = new THREE.Mesh(bx(0.10, 0.10, 0.85), M(0xef4444)); topArm.position.set(0, 2.02, 0.05);
        const seat = new THREE.Mesh(bx(0.36, 0.42, 0.42), M(0x334155)); seat.position.set(0, 0.21, 0.38);
        const latBar = new THREE.Mesh(cy(0.015, 0.95), M(0xcbd5e1)); latBar.rotation.z = Math.PI / 2; latBar.position.set(0, 1.65, 0.38);
        lat.add(tower, stack, topArm, seat, latBar);
        lat.position.set(-1.15, 0.03, -2.55);
        fg.add(lat);

        [-1.1, 0.1].forEach((mx, idx) => {
          add(bx(0.75, 0.025, 1.75), M(idx === 0 ? 0x0d9488 : 0x6366f1), mx, 0.04, 1.85);
        });
        [0xf59e0b, 0x10b981, 0xef4444].forEach((kc, idx) => {
          add(new THREE.SphereGeometry(0.11, 12, 12), M(kc), 1.05 + idx * 0.28, 0.14, 2.35);
        });

        const bagStand = new THREE.Group();
        const pole = new THREE.Mesh(cy(0.05, 2.15), M(0x1e293b)); pole.position.set(0.35, 1.08, 0);
        const arm = new THREE.Mesh(bx(0.55, 0.06, 0.06), M(0x1e293b)); arm.position.set(0.10, 2.12, 0);
        const bag = new THREE.Mesh(cy(0.18, 1.05), M(0x991b1b)); bag.position.set(-0.12, 1.35, 0);
        bagStand.add(pole, arm, bag);
        bagStand.position.set(4.15, 0.03, 2.35);
        fg.add(bagStand);

        return fg;
      }

      add(bx(r.w - 0.1, 0.02, 3.65), M(0xcbd5e1), 0, 0.01, 0);

      if (r.kind === 'Dining Room') {
        const dgTable = new THREE.Group();
        const tableTop = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.05, 28), M(0x92400e));
        tableTop.position.y = 0.74;
        const tablePed = new THREE.Mesh(cy(0.11, 0.72), M(0x78350f));
        tablePed.position.y = 0.36;
        const tableBase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.40, 0.04, 20), M(0x5c280b));
        tableBase.position.y = 0.02;
        dgTable.add(tableTop, tablePed, tableBase);

        const jugMat = new THREE.MeshLambertMaterial({ color: 0xbae6fd, emissive: 0x0284c7, transparent: true, opacity: 0.85 });
        const jug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.22, 16), jugMat);
        jug.position.set(0, 0.87, 0);
        const jugLid = new THREE.Mesh(cy(0.068, 0.02), M(0x0284c7));
        jugLid.position.set(0, 0.99, 0);
        dgTable.add(jug, jugLid);

        const glassMat = new THREE.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.85 });
        for (let i = 0; i < 6; i++) {
          const ang = i * (Math.PI / 3);
          const sinA = Math.sin(ang), cosA = Math.cos(ang);

          const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.018, 16), M(0xffffff));
          plate.position.set(sinA * 0.50, 0.774, cosA * 0.50);
          dgTable.add(plate);

          const gAng = ang + 0.26;
          const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.095, 12), glassMat);
          glass.position.set(Math.sin(gAng) * 0.52, 0.812, Math.cos(gAng) * 0.52);
          dgTable.add(glass);

          const chairG = new THREE.Group();
          const seat = new THREE.Mesh(bx(0.36, 0.05, 0.36), M(0xb45309));
          seat.position.y = 0.44;
          const backRest = new THREE.Mesh(bx(0.36, 0.44, 0.045), M(0x78350f));
          backRest.position.set(0, 0.68, 0.16);
          [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]].forEach(([lx, lz]) => {
            const leg = new THREE.Mesh(bx(0.035, 0.44, 0.035), M(0x5c280b));
            leg.position.set(lx, 0.22, lz);
            chairG.add(leg);
          });
          chairG.add(seat, backRest);
          chairG.position.set(sinA * 1.04, 0, cosA * 1.04);
          chairG.rotation.y = ang;
          dgTable.add(chairG);
        }
        fg.add(dgTable);
      } else if (r.kind.includes('Bedroom') || r.kind === 'Back Suite' || r.kind === 'Master Bedroom') {
        add(bx(1.35, 0.24, 2.05), M(0x78350f), -0.78, 0.12, -0.72);
        add(bx(1.35, 0.72, 0.08), M(0x5c280b), -0.78, 0.48, -1.72);
        add(bx(1.25, 0.18, 1.92), M(0xf8fafc), -0.78, 0.33, -0.72);
        add(bx(1.27, 0.19, 1.15), M(0x3b82f6), -0.78, 0.34, -0.32);
        add(bx(0.46, 0.09, 0.28), M(0xffffff), -1.04, 0.45, -1.45);
        add(bx(0.46, 0.09, 0.28), M(0xffffff), -0.52, 0.45, -1.45);

        if (r.row === 'back' && r.c === 0) {
          const almariG = new THREE.Group();
          const body = new THREE.Mesh(bx(0.54, 1.88, 1.08), M(0x78350f));
          body.position.y = 0.94;
          const topCrown = new THREE.Mesh(bx(0.58, 0.06, 1.14), M(0x5c280b));
          topCrown.position.y = 1.90;
          const doorSeam = new THREE.Mesh(bx(0.02, 1.76, 0.015), M(0x3f1d0b));
          doorSeam.position.set(-0.275, 0.94, 0);
          const handleL = new THREE.Mesh(cy(0.012, 0.22), M(0xfacc15));
          handleL.position.set(-0.285, 0.98, 0.07);
          const handleR = new THREE.Mesh(cy(0.012, 0.22), M(0xfacc15));
          handleR.position.set(-0.285, 0.98, -0.07);
          almariG.add(body, topCrown, doorSeam, handleL, handleR);
          almariG.position.set(1.28, 0.02, 0.55);
          fg.add(almariG);
        }

        if (r.kind === 'Guest Bedroom') {
          const dtG = new THREE.Group();
          const deskTop = new THREE.Mesh(bx(0.48, 0.04, 1.05), M(0x92400e));
          deskTop.position.set(0, 0.74, 0);
          const sideCab = new THREE.Mesh(bx(0.44, 0.72, 0.36), M(0x78350f));
          sideCab.position.set(0, 0.36, 0.32);
          const drawerHandle = new THREE.Mesh(bx(0.02, 0.03, 0.12), M(0xfacc15));
          drawerHandle.position.set(-0.23, 0.56, 0.32);
          const leg1 = new THREE.Mesh(bx(0.05, 0.72, 0.05), M(0x5c280b)); leg1.position.set(-0.18, 0.36, -0.46);
          const leg2 = new THREE.Mesh(bx(0.05, 0.72, 0.05), M(0x5c280b)); leg2.position.set(0.18, 0.36, -0.46);

          const mFrame = new THREE.Mesh(bx(0.05, 0.98, 0.68), M(0x5c280b));
          mFrame.position.set(0.18, 1.25, 0);
          const mGlass = new THREE.Mesh(bx(0.02, 0.88, 0.58), M(0xe0f2fe, 0x0284c7));
          mGlass.position.set(0.15, 1.25, 0);

          const jewelBox = new THREE.Mesh(bx(0.16, 0.08, 0.22), M(0xe11d48));
          jewelBox.position.set(-0.04, 0.80, 0.32);
          const perf1 = new THREE.Mesh(cy(0.03, 0.12), M(0xa855f7, 0x6b21a8));
          perf1.position.set(-0.05, 0.82, -0.22);
          const perf2 = new THREE.Mesh(bx(0.05, 0.10, 0.05), M(0xf59e0b));
          perf2.position.set(0.03, 0.81, -0.32);
          const brush = new THREE.Mesh(bx(0.16, 0.025, 0.05), M(0x1e293b));
          brush.position.set(-0.08, 0.775, 0.04);

          const stoolSeat = new THREE.Mesh(bx(0.34, 0.08, 0.38), M(0xf43f5e));
          stoolSeat.position.set(-0.42, 0.44, -0.08);
          [[-0.55, -0.22], [-0.29, -0.22], [-0.55, 0.06], [-0.29, 0.06]].forEach(([sx, sz]) => {
            const sLeg = new THREE.Mesh(bx(0.035, 0.40, 0.035), M(0x5c280b));
            sLeg.position.set(sx, 0.20, sz);
            dtG.add(sLeg);
          });

          dtG.add(deskTop, sideCab, drawerHandle, leg1, leg2, mFrame, mGlass, jewelBox, perf1, perf2, brush, stoolSeat);
          dtG.position.set(1.30, 0.02, -0.25);
          fg.add(dtG);
        }
      } else if (r.kind === 'Kitchen') {
        add(bx(2.9, 0.82, 0.65), M(0x475569), 0, 0.41, -1.48);
        add(bx(2.96, 0.05, 0.72), M(0xf1f5f9), 0, 0.84, -1.46);
        add(bx(0.65, 0.82, 1.5), M(0x475569), -1.12, 0.41, -0.45);
        add(bx(0.72, 0.05, 1.54), M(0xf1f5f9), -1.10, 0.84, -0.45);
        add(bx(1.7, 0.04, 0.24), M(0x92400e), 0.35, 1.52, -1.72);
        add(bx(1.7, 0.04, 0.24), M(0x92400e), 0.35, 1.92, -1.72);
        const jarColors = [0xef4444, 0xf59e0b, 0x10b981, 0x3b82f6, 0x8b5cf6];
        for (let i = 0; i < 5; i++) {
          add(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10), M(jarColors[i]), -0.25 + i * 0.28, 1.61, -1.70);
          add(bx(0.18, 0.08, 0.16), M(0xffffff), -0.20 + i * 0.28, 1.98, -1.70);
        }
      } else if (r.kind === 'Study Room') {
        add(bx(1.5, 0.06, 0.72), M(0x92400e), 0, 0.76, -1.18);
        add(bx(0.06, 0.74, 0.66), M(0x1e293b), -0.68, 0.37, -1.18);
        add(bx(0.36, 0.74, 0.66), M(0x78350f), 0.54, 0.37, -1.18);
        add(bx(0.46, 0.06, 0.44), M(0x1e293b), 0, 0.46, -0.48);
        add(bx(0.44, 0.48, 0.06), M(0x334155), 0, 0.72, -0.28);
        add(new THREE.CylinderGeometry(0.03, 0.03, 0.44, 8), M(0x64748b), 0, 0.23, -0.48);
        add(bx(0.45, 0.03, 0.45), M(0x0f172a), 0, 0.02, -0.48);
        add(bx(0.35, 1.5, 0.75), M(0x78350f), -1.32, 0.75, -1.25);
        add(bx(0.28, 0.22, 0.65), M(0x2563eb), -1.30, 0.52, -1.25);
        add(bx(0.28, 0.22, 0.65), M(0xdc2626), -1.30, 0.95, -1.25);
      } else if (r.kind.includes('Hall') || r.kind.includes('Living')) {
        add(bx(1.5, 0.42, 0.42), M(0x78350f), 0, 0.21, -1.58);
        add(bx(1.85, 0.28, 0.72), M(0x334155), 0, 0.16, 1.12);
        add(bx(1.85, 0.46, 0.16), M(0x1e293b), 0, 0.50, 1.40);
        add(bx(0.16, 0.36, 0.72), M(0x1e293b), -0.86, 0.34, 1.12);
        add(bx(0.16, 0.36, 0.72), M(0x1e293b), 0.86, 0.34, 1.12);
        add(bx(0.55, 0.10, 0.54), M(0x64748b), -0.56, 0.33, 1.08);
        add(bx(0.55, 0.10, 0.54), M(0x64748b), 0, 0.33, 1.08);
        add(bx(0.55, 0.10, 0.54), M(0x64748b), 0.56, 0.33, 1.08);
        add(bx(0.95, 0.05, 0.48), M(0x92400e), 0, 0.32, 0.18);
        add(bx(0.85, 0.30, 0.38), M(0x475569), 0, 0.15, 0.18);
      }
      return fg;
    }

    function getDevPos(r, d) {
      if (r.isParking) {
        if (d === 'p_light') return [0, 0, 0];
        if (d === 'p_cctv') return [0, 0, 0];
        if (d === 'ev_charger') return [7.4, 0, -3.2];
      }
      if (r.isSuperShop) {
        if (d === 'light') return [-3.8, 0, -1.6];
        if (d === 'ac') return [0.0, 0, -3.72];
        if (d === 'chiller') return [-7.4, 0.03, -1.6];
        if (d === 'pos_reg') return [4.6, 0.03, 2.55];
        if (d === 'cctv') return [7.6, 0, -3.65];
      }
      if (r.isGateZone) {
        if (d === 'gate_cctv') return [0, 0, 0];
      }
      if (r.isRoof) {
        if (d === 'roof_cctv') return [-8.85, 2.15, 1.10];
      }
      if (r.isWashroom) {
        if (d === 'w_light') return [0.35, 0, 0.25];
        if (d === 'w_fan') return [-0.45, 0, -0.60];
        if (d === 'geyser') return [0.35, 0, -0.52];
      }
      if (r.isPumpRoom) {
        if (d === 'sub_pump') return [-0.15, 0.15, 0.10];
        if (d === 'light') return [0.55, 0, -0.45];
      }
      if (r.isGym) {
        if (d === 'treadmill') return [1.15, 0.03, -2.2];
        if (d === 'ex_bike') return [3.25, 0.03, -2.1];
        if (d === 'vib_plate') return [2.15, 0.03, 0.45];
        if (d === 'charger') return [4.25, 0.03, -0.35];
        if (d === 'ac') return [2.2, 0, -3.72];
        if (d === 'light') return [-2.2, 0, 1.4];
        if (d === 'cctv') return [-4.85, 0, -3.65];
        if (d === 'b_light') return [0, 0.15, 4.8];
      }
      if (d === 'b_light') return [0, 0.15, 2.85];
      if (r.kind.includes('Bedroom') || r.kind === 'Back Suite' || r.kind === 'Master Bedroom') {
        if (d === 'charger') return [0.18, 0, -1.50];
        if (d === 'ac') return [-0.35, 0, -1.76];
        if (d === 'heater') return [-0.78, 0, 1.65];
        if (d === 'light') return [-0.95, 0, -0.85];
        if (d === 'fan') return [0.45, 0, 0.72];
      }
      if (r.kind === 'Kitchen') {
        if (d === 'fridge') return [-1.12, 0, 0.80];
        if (d === 'washer') return [1.05, 0, 0.80];
        if (d === 'kettle') return [-1.10, 0.86, -0.80];
        if (d === 'blender') return [-1.10, 0.86, -0.20];
        if (d === 'induction') return [-0.45, 0.86, -1.48];
        if (d === 'rice') return [0.35, 0.86, -1.48];
        if (d === 'oven') return [1.08, 0.86, -1.48];
        if (d === 'k_light') return [0.55, 0, 0.65];
      }
      if (r.kind === 'Study Room') {
        if (d === 'desktop') return [0, 0.79, -1.18];
        if (d === 'light') return [-0.95, 0, -0.75];
        if (d === 'fan') return [0.45, 0, 0.72];
      }
      if (r.kind.includes('Hall') || r.kind.includes('Living')) {
        if (d === 'tv') return [0, 0.42, -1.62];
        if (d === 'router') return [-0.58, 0.42, -1.58];
        if (d === 'cctv') return [1.38, 0, -1.68];
        if (d === 'light') return [-0.95, 0, -0.85];
        if (d === 'h_fan') return [0.42, 0, 0.68];
      }
      if (r.kind === 'Dining Room') {
        if (d === 'light') return [-0.95, 0, -0.95];
        if (d === 'fan') return [0.52, 0, 0.72];
      }
      const DEF = { light: [-.95, 0, -.75], k_light: [-.95, 0, -.75], fan: [.45, 0, .70], h_fan: [.45, 0, .70], tv: [0, 0, -1.65], fridge: [-1.2, 0, -1.4], ac: [.9, 0, -1.7], heater: [1.0, 0, 1.1] };
      return DEF[d] || [0, 0, 0];
    }

    function mk(d, r) {
      const g = new THREE.Group(), M = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 }), o = { g };
      const a = (geo, mt, x, y, z) => { const q = new THREE.Mesh(geo, mt); q.position.set(x, y, z); q.userData.dev = d; g.add(q); return q; };
      const bx = (w, h, e) => new THREE.BoxGeometry(w, h, e), cy = (r, h) => new THREE.CylinderGeometry(r, r, h, 12), sp = r => new THREE.SphereGeometry(r, 12, 12);
      let top = 1.8;

      if (d === 'sub_pump') {
        a(cy(0.22, 0.92), M(0x0284c7), 0, 0.46, 0);
        a(cy(0.24, 0.10), M(0x0f172a), 0, 0.94, 0);
        a(cy(0.23, 0.18), M(0x334155), 0, 0.10, 0);
        a(cy(0.055, 0.85), M(0x38bdf8), 0, 1.35, 0);
        a(bx(0.14, 0.14, 0.65), M(0x0369a1), 0, 1.75, -0.30);
        o.em = M(0x0f172a);
        a(sp(0.045), o.em, 0, 0.82, 0.23); o.ec = 0x22c55e;

        const hpCanvas = document.createElement('canvas'); hpCanvas.width = 256; hpCanvas.height = 96;
        const hx = hpCanvas.getContext('2d');
        hx.fillStyle = '#fef08a'; hx.fillRect(0, 0, 256, 96);
        hx.strokeStyle = '#0f172a'; hx.lineWidth = 10; hx.strokeRect(5, 5, 246, 86);
        hx.fillStyle = '#0f172a'; hx.font = '900 54px "Inter", system-ui, sans-serif';
        hx.textAlign = 'center'; hx.textBaseline = 'middle';
        hx.fillText('1.5 HP', 128, 50);
        const hpTex = new THREE.CanvasTexture(hpCanvas);
        const plateSideMat = M(0x0f172a);
        const plateFaceMat = new THREE.MeshBasicMaterial({ map: hpTex });
        const plateMats = [plateSideMat, plateSideMat, plateSideMat, plateSideMat, plateFaceMat, plateFaceMat];
        const hpBoard = new THREE.Mesh(bx(0.68, 0.26, 0.05), plateMats);
        hpBoard.position.set(0, 0.56, 0.25);
        hpBoard.userData.dev = d;
        g.add(hpBoard);
        top = 1.95;
      } else if (d === 'treadmill') {
        a(bx(0.85, 0.12, 1.78), M(0x1e293b), 0, 0.06, 0);
        a(bx(0.62, 0.03, 1.55), M(0x0f172a), 0, 0.13, 0.05);
        a(bx(0.06, 1.18, 0.08), M(0x334155), -0.38, 0.62, -0.72);
        a(bx(0.06, 1.18, 0.08), M(0x334155), 0.38, 0.62, -0.72);
        a(bx(0.84, 0.14, 0.34), M(0x1e293b), 0, 1.22, -0.68);
        o.em = M(0x0f172a); a(bx(0.44, 0.10, 0.22), o.em, 0, 1.26, -0.68); o.ec = 0x22c55e;
        top = 1.52;
      } else if (d === 'ex_bike') {
        a(bx(0.52, 0.06, 1.05), M(0x1e293b), 0, 0.03, 0);
        o.bl = new THREE.Group(); o.bl.position.set(0, 0.36, -0.28); g.add(o.bl);
        const fly = new THREE.Mesh(cy(0.22, 0.07), M(0x0ea5e9)); fly.rotation.z = Math.PI / 2; o.bl.add(fly);
        o.wheelSpin = true;
        a(bx(0.12, 0.58, 0.12), M(0x334155), 0, 0.55, 0.28);
        a(bx(0.24, 0.07, 0.28), M(0x0f172a), 0, 0.86, 0.28);
        a(bx(0.08, 0.85, 0.08), M(0x334155), 0, 0.68, -0.32);
        a(bx(0.46, 0.05, 0.14), M(0x0f172a), 0, 1.12, -0.32);
        o.em = M(0x0f172a); a(bx(0.20, 0.12, 0.04), o.em, 0, 1.18, -0.28); o.ec = 0x38bdf8;
        top = 1.42;
      } else if (d === 'vib_plate') {
        a(bx(0.72, 0.16, 0.58), M(0x1e293b), 0, 0.08, 0);
        o.em = M(0x334155); a(bx(0.62, 0.04, 0.48), o.em, 0, 0.17, 0); o.ec = 0x8b5cf6;
        a(bx(0.12, 0.92, 0.10), M(0x475569), 0, 0.54, -0.22);
        a(bx(0.38, 0.08, 0.20), M(0x0f172a), 0, 1.02, -0.20);
        top = 1.25;
      } else if (d === 'p_light') {
        o.em = M(0xfef3c7);
        [-5.2, 0, 5.2].forEach(lx => {
          a(bx(1.8, .08, .22), M(0x475569), lx, 2.52, 0);
          a(bx(1.65, .04, .16), o.em, lx, 2.47, 0);
        });
        o.ec = 0xfde047; top = 2.62;
      } else if (d === 'p_cctv') {
        o.em = M(0x7f1d1d); o.ec = 0xef4444;
        [[-7.6, -3.5, 0.55], [7.6, 3.3, -2.55]].forEach(([cx, cz, yaw]) => {
          const cg = new THREE.Group();
          const brk = new THREE.Mesh(bx(.08, .10, .04), M(0xe2e8f0)); brk.position.set(0, 2.08, 0); brk.userData.dev = d;
          const camHead = new THREE.Group();
          const housing = new THREE.Mesh(bx(.12, .11, .22), M(0xf8fafc)); housing.userData.dev = d;
          const sunshield = new THREE.Mesh(bx(.13, .02, .25), M(0xcbd5e1)); sunshield.position.y = .06;
          const lens = new THREE.Mesh(cy(.038, .04), M(0x0f172a)); lens.rotation.x = Math.PI / 2; lens.position.z = .11;
          const irLed = new THREE.Mesh(sp(.014), o.em); irLed.position.set(.035, .02, .115);
          camHead.add(housing, sunshield, lens, irLed);
          camHead.position.set(0, 2.02, .14);
          camHead.rotation.set(0.45, yaw, 0);
          cg.add(brk, camHead);
          cg.position.set(cx, 0, cz);
          g.add(cg);
        });
        top = 2.28;
      } else if (d === 'gate_cctv') {
        o.em = M(0x7f1d1d); o.ec = 0xef4444;
        [-7.6, 7.6].forEach(gx => {
          a(sp(0.06), o.em, gx, 0.45, 0);
        });
        top = 0.65;
      } else if (d === 'roof_cctv') {
        o.em = M(0x7f1d1d); o.ec = 0xef4444;
        top = 0.25;
      } else if (d === 'ev_charger') {
        a(bx(.38, 1.35, .26), M(0x0f766e), 0, .68, 0);
        o.em = M(0x0f172a); a(bx(.24, .22, .02), o.em, 0, 1.02, .135); o.ec = 0x22c55e;
        a(cy(.02, .8), M(0x1e293b), .22, .65, 0);
        top = 1.55;
      } else if (d === 'chiller') {
        a(bx(0.82, 1.85, 2.6), M(0xe0f2fe), 0, 0.93, 0);
        a(bx(0.84, 0.14, 2.62), M(0x0284c7), 0, 1.88, 0);
        o.em = M(0x0f172a); a(bx(0.04, 1.45, 2.25), o.em, 0.42, 0.96, 0); o.ec = 0x38bdf8;
        top = 2.05;
      } else if (d === 'pos_reg') {
        a(bx(0.45, 0.24, 0.36), M(0x1e293b), 0, 0.95, 0);
        o.em = M(0x0f172a); a(bx(0.28, 0.18, 0.04), o.em, 0, 1.14, 0.06); o.ec = 0x22c55e;
        top = 1.32;
      } else if (d === 'b_light') {
        o.em = M(0xfef9c3);
        a(sp(0.08), o.em, 0, 2.28, 0);
        o.ec = 0xfacc15; top = 2.45;
      } else if (d === 'w_light') {
        a(cy(0.14, 0.04), M(0x334155), 0, 2.24, 0);
        o.em = M(0xfef9c3); a(sp(0.10), o.em, 0, 2.18, 0);
        o.ec = 0xfde047; top = 2.34;
      } else if (d === 'w_fan') {
        a(bx(0.38, 0.38, 0.08), M(0xf8fafc), 0, 1.86, 0);
        a(bx(0.32, 0.32, 0.09), M(0x1e293b), 0, 1.86, 0);
        o.bl = new THREE.Group(); o.bl.position.set(0, 1.86, 0.02); g.add(o.bl);
        for (let i = 0; i < 4; i++) {
          const b = new THREE.Mesh(bx(0.26, 0.05, 0.018), M(0x38bdf8));
          b.rotation.z = i * (Math.PI / 2);
          b.userData.dev = d;
          o.bl.add(b);
        }
        o.em = M(0x0f172a);
        a(sp(0.022), o.em, 0.14, 1.71, 0.045); o.ec = 0x38bdf8;
        o.ventSpin = true; top = 2.18;
      } else if (d === 'geyser') {
        a(cy(0.16, 0.52), M(0xf8fafc), 0, 1.72, 0.16);
        a(cy(0.162, 0.04), M(0x0284c7), 0, 1.94, 0.16);
        a(cy(0.162, 0.04), M(0x0284c7), 0, 1.50, 0.16);
        o.em = M(0x1e293b);
        a(bx(0.08, 0.05, 0.02), o.em, 0, 1.66, 0.325); o.ec = 0xea580c;
        a(cy(0.012, 0.28), M(0xef4444), -0.05, 1.32, 0.16);
        a(cy(0.012, 0.28), M(0x3b82f6), 0.05, 1.32, 0.16);
        top = 2.12;
      } else if (d === 'light' || d === 'k_light') {
        a(cy(.012, .45), M(0x64748b), 0, 2.15, 0);
        o.em = M(0xfff3c4); a(sp(.15), o.em, 0, 1.88, 0); o.ec = 0xffc94d;
        top = 2.35;
      } else if (d === 'fan' || d === 'h_fan') {
        a(cy(.02, .30), M(0x64748b), 0, 2.24, 0); a(cy(.11, .07), M(0x475569), 0, 2.06, 0);
        o.bl = new THREE.Group(); o.bl.position.y = 2.06; g.add(o.bl);
        for (let i = 0; i < 3; i++) {
          const p = new THREE.Group(); p.rotation.y = i * 2.094; o.bl.add(p);
          const q = new THREE.Mesh(bx(.44, .018, .10), M(0x94a3b8)); q.position.x = .26; q.userData.dev = d; p.add(q);
        }
        top = 2.4;
      } else if (d === 'ac') {
        a(bx(1.15, .30, .24), M(0xf8fafc), 0, 2.08, 0);
        a(bx(1.08, .04, .25), M(0x94a3b8), 0, 1.96, .01);
        o.em = M(0x0f172a); a(bx(.18, .07, .02), o.em, .38, 2.08, .125); o.ec = 0x22c55e;
        top = 2.35;
      } else if (d === 'heater') {
        a(bx(.68, .46, .18), M(0x334155), 0, .25, 0);
        a(bx(.56, .30, .02), M(0x1e293b), 0, .26, .09);
        o.em = M(0x475569);
        a(cy(.015, .50), o.em, 0, .32, .105).rotation.z = Math.PI / 2;
        a(cy(.015, .50), o.em, 0, .20, .105).rotation.z = Math.PI / 2;
        o.ec = 0xf97316;
        top = .65;
      } else if (d === 'charger') {
        a(bx(.58, .72, .48), M(0x78350f), 0, .36, 0);
        a(bx(.64, .04, .54), M(0x92400e), 0, .74, 0);
        a(bx(.24, .16, .03), M(0xf8fafc), 0, .98, -.26);
        a(bx(.04, .04, .04), M(0x1e293b), -.05, .98, -.24);
        a(bx(.04, .04, .04), M(0x1e293b), .05, .98, -.24);
        o.phones = [];
        const px = [-0.18, 0, 0.18];
        for (let i = 0; i < 3; i++) {
          const pg = new THREE.Group();
          const body = new THREE.Mesh(bx(.09, .015, .17), M(0x0f172a)); body.userData.dev = d;
          const scrMat = M(0x1e293b);
          const scr = new THREE.Mesh(bx(.078, .005, .15), scrMat); scr.position.y = .009; scr.userData.dev = d;
          const wire = new THREE.Mesh(cy(.005, .24), M(0xe2e8f0)); wire.rotation.x = Math.PI / 2.4; wire.position.set(0, .08, -.14);
          pg.add(body, scr, wire);
          pg.position.set(px[i], .77, .03);
          g.add(pg);
          o.phones.push({ pg, scrMat });
        }
        top = 1.22;
      } else if (d === 'fridge') {
        a(bx(.68, 1.68, .66), M(0xe2e8f0), 0, .84, 0);
        a(bx(.69, .02, .68), M(0x64748b), 0, 1.15, 0);
        a(bx(.03, .32, .04), M(0x475569), .26, 1.42, .34);
        a(bx(.03, .55, .04), M(0x475569), .26, .78, .34);
        o.em = M(0x1e293b); a(bx(.14, .08, .02), o.em, 0, 1.42, .335); o.ec = 0x22c55e;
        top = 1.85;
      } else if (d === 'washer') {
        a(bx(.62, .85, .60), M(0xf8fafc), 0, .425, 0);
        a(bx(.62, .16, .03), M(0xe2e8f0), 0, .76, .295);
        a(cy(.028, .03), M(0x334155), -.20, .76, .31).rotation.x = Math.PI / 2;
        o.em = M(0x0f172a); a(bx(.14, .06, .02), o.em, .16, .76, .312); o.ec = 0x0ea5e9;
        const outerRim = new THREE.Mesh(new THREE.TorusGeometry(.19, .032, 12, 24), M(0x475569));
        outerRim.position.set(0, .38, .305); g.add(outerRim);
        const drumGlass = new THREE.Mesh(cy(.175, .03), new THREE.MeshLambertMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 }));
        drumGlass.rotation.x = Math.PI / 2; drumGlass.position.set(0, .38, .30); g.add(drumGlass);
        o.bl = new THREE.Group(); o.bl.position.set(0, .38, .26); g.add(o.bl);
        for (let i = 0; i < 3; i++) {
          const paddle = new THREE.Mesh(bx(.03, .28, .03), M(0x94a3b8));
          paddle.rotation.z = i * 2.094; o.bl.add(paddle);
        }
        o.ventSpin = true;
        top = 1.05;
      } else if (d === 'kettle') {
        a(cy(.11, .03), M(0x1e293b), 0, .015, 0);
        o.em = M(0x94a3b8); a(cy(.09, .22), o.em, 0, .14, 0); o.ec = 0xef4444;
        a(bx(.03, .14, .08), M(0x1e293b), .10, .15, 0);
        top = .42;
      } else if (d === 'oven') {
        a(bx(.48, .28, .34), M(0x1e293b), 0, .14, 0);
        o.em = M(0x0f172a); a(bx(.30, .20, .02), o.em, -.05, .14, .172); o.ec = 0xf59e0b;
        a(bx(.10, .20, .02), M(0x334155), .17, .14, .172);
        top = .45;
      } else if (d === 'rice') {
        o.em = M(0xf8fafc); a(cy(.14, .20), o.em, 0, .10, 0); o.ec = 0x84cc16;
        a(cy(.13, .04), M(0x475569), 0, .21, 0);
        top = .40;
      } else if (d === 'induction') {
        a(bx(.36, .04, .38), M(0x0f172a), 0, .02, 0);
        o.em = M(0x1e293b); a(cy(.12, .006), o.em, 0, .042, 0); o.ec = 0xdc2626;
        top = .25;
      } else if (d === 'blender') {
        a(cy(.09, .14), M(0x334155), 0, .07, 0);
        o.em = M(0xcbd5e1); a(cy(.08, .22), o.em, 0, .25, 0); o.ec = 0x8b5cf6;
        top = .50;
      } else if (d === 'desktop') {
        a(bx(.18, .02, .14), M(0x1e293b), -.12, .01, -.05);
        a(bx(.04, .14, .04), M(0x334155), -.12, .08, -.08);
        o.em = M(0x0f172a); a(bx(.64, .36, .03), o.em, -.12, .28, -.06); o.ec = 0x38bdf8;
        a(bx(.36, .015, .13), M(0x1e293b), -.12, .01, .14);
        a(bx(.06, .02, .09), M(0x334155), .14, .012, .14);
        a(bx(.20, .42, .40), M(0x0f172a), .44, .21, -.02);
        a(bx(.01, .34, .32), M(0x3b82f6), .338, .21, -.02);
        top = .62;
      } else if (d === 'tv') {
        a(bx(.18, .03, .14), M(0x1e293b), 0, .015, 0);
        a(bx(.06, .12, .04), M(0x334155), 0, .08, 0);
        o.em = M(0x0f172a); a(bx(1.18, .66, .04), o.em, 0, .44, 0); o.ec = 0x3b82f6;
        a(bx(.20, .14, .03), M(0xf8fafc), .76, .35, -.14);
        a(bx(.05, .05, .04), M(0x0f172a), .76, .35, -.12);
        const cord = new THREE.Mesh(cy(.006, .34), M(0x0f172a));
        cord.rotation.z = Math.PI / 2; cord.position.set(.62, .35, -.11); g.add(cord);
        top = .92;
      } else if (d === 'router') {
        o.em = M(0x0f172a); a(bx(.22, .04, .15), o.em, 0, .02, 0); o.ec = 0x14b8a6;
        a(cy(.006, .16), M(0x1e293b), -.08, .10, -.05);
        a(cy(.006, .16), M(0x1e293b), .08, .10, -.05);
        top = .28;
      } else if (d === 'cctv') {
        a(bx(.08, .10, .04), M(0xe2e8f0), 0, 2.08, 0);
        a(cy(.015, .14), M(0x94a3b8), 0, 2.05, .07).rotation.x = Math.PI / 2;
        const camHead = new THREE.Group();
        const housing = new THREE.Mesh(bx(.12, .11, .22), M(0xf8fafc)); housing.userData.dev = d;
        const sunshield = new THREE.Mesh(bx(.13, .02, .25), M(0xcbd5e1)); sunshield.position.y = .06;
        const lens = new THREE.Mesh(cy(.038, .04), M(0x0f172a)); lens.rotation.x = Math.PI / 2; lens.position.z = .11;
        o.em = M(0x7f1d1d);
        const irLed = new THREE.Mesh(sp(.014), o.em); irLed.position.set(.035, .02, .115); o.ec = 0xef4444;
        camHead.add(housing, sunshield, lens, irLed);
        camHead.position.set(0, 2.02, .16);
        camHead.rotation.set(0.45, -0.55, 0);
        g.add(camHead);
        top = 2.28;
      }

      o.dm = M(0x64748b, 0x64748b); o.dot = a(sp(.065), o.dm, 0, top, 0);
      g.position.set(...getDevPos(r, d));
      return o;
    }

    function buildDevs(r) {
      if (dg) scene.remove(dg); if (bh) { scene.remove(bh); bh = null; } dobj = {}; dg = null; if (!r) return;
      if (r.isStair || r.isLift) return;
      const h = r.h || (r.isWashroom ? 2.32 : 2.4);
      dg = new THREE.Group(); dg.position.set(r.pos.x, r.pos.y - h / 2, r.pos.z);
      dg.add(buildFurniture(r));
      scene.add(dg);
      r.devs.forEach(d => { dobj[d] = mk(d, r); dg.add(dobj[d].g); }); vis(); hl();
    }

    function vis() {
      if (!sel || sel.isStair || sel.isLift) return;
      sel.devs.forEach(d => {
        const o = dobj[d];
        if (!o) return;
        const on = hist[K(sel, d)][N - 1] > 0;
        if (o.em) o.em.emissive.set(on ? o.ec : 0);
        if (o.dm) o.dm.emissive.set(on ? 0x22c55e : 0x64748b);
        o.spin = on;
        if (d === 'charger' && o.phones) {
          const activePhones = off[K(sel, d)] ? 0 : phoneCount;
          o.phones.forEach((p, idx) => {
            p.pg.visible = (idx < phoneCount);
            p.scrMat.emissive.set(idx < activePhones ? 0x10b981 : 0x000000);
          });
        }
      });
    }

    function hl() {
      if (bh) { scene.remove(bh); bh = null; }
      if (sel && dsel) {
        if (sel.isLift && liftCabin && liftCabin.userData.devRefs && liftCabin.userData.devRefs[dsel]) {
          bh = new THREE.BoxHelper(liftCabin.userData.devRefs[dsel], 0x3b82f6);
          scene.add(bh);
        } else if (sel.isRoof && dsel === 'roof_cctv' && roofCctvUnit) {
          bh = new THREE.BoxHelper(roofCctvUnit, 0x3b82f6);
          scene.add(bh);
        } else if (dobj[dsel]) {
          bh = new THREE.BoxHelper(dobj[dsel].g, 0x3b82f6);
          scene.add(bh);
        }
      }
    }

    /* =========================================================================
       6. CAMERA & FULL 360° FREE ORBIT / PAN / ZOOM CONTROLS
       ========================================================================= */
    const cur = { t: new THREE.Vector3(0, 5.8, -1.5), rad: 33, th: .48, ph: 1.08 }, goal = { t: new THREE.Vector3(0, 5.8, -1.5), rad: 33 };
    function setCam() {
      cam.position.set(
        cur.t.x + cur.rad * Math.sin(cur.ph) * Math.sin(cur.th),
        cur.t.y + cur.rad * Math.cos(cur.ph),
        cur.t.z + cur.rad * Math.sin(cur.ph) * Math.cos(cur.th)
      );
      cam.lookAt(cur.t);
    }
    function rs() { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    new ResizeObserver(rs).observe(el); rs();

    let drag = null; const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      drag = { x: e.clientX, y: e.clientY, m: 0, pan: (e.button === 2 || e.button === 1 || e.shiftKey) };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.m += Math.abs(dx) + Math.abs(dy);
      if (drag.pan) {
        const panScale = cur.rad * 0.0014;
        const rightX = Math.cos(cur.th), rightZ = -Math.sin(cur.th);
        goal.t.x -= dx * panScale * rightX;
        goal.t.z -= dx * panScale * rightZ;
        goal.t.y = Math.max(-3.0, Math.min(18.0, goal.t.y + dy * panScale));
      } else {
        cur.th -= dx * .0085;
        cur.ph = Math.max(.12, Math.min(1.54, cur.ph - dy * .0065));
      }
    });
    cv.addEventListener('pointerup', e => { if (drag && drag.m < 6 && !drag.pan) tap(e); drag = null; });
    cv.addEventListener('pointercancel', () => { drag = null; });
    cv.addEventListener('wheel', e => { e.preventDefault(); goal.rad = Math.max(1.8, Math.min(60, goal.rad * (1 + Math.sign(e.deltaY) * .1))); }, { passive: false });

    function tap(e) {
      const b = cv.getBoundingClientRect();
      v2.set((e.clientX - b.left) / b.width * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      ray.setFromCamera(v2, cam);
      if (sel && sel.isRoof && roofCctvUnit) {
        const rObjs = [];
        roofCctvUnit.traverse(c => { if (c.isMesh && c.userData.dev) rObjs.push(c); });
        const rh = ray.intersectObjects(rObjs, false)[0];
        if (rh && rh.object.userData.dev) { dsel = rh.object.userData.dev; hl(); ui(); return; }
      }
      if (sel && sel.isLift && liftShaftGroup) {
        const lObjs = [];
        liftShaftGroup.traverse(c => { if (c.isMesh && c.userData.dev) lObjs.push(c); });
        const lh = ray.intersectObjects(lObjs, false)[0];
        if (lh && lh.object.userData.dev) { dsel = lh.object.userData.dev; hl(); ui(); return; }
      }
      if (sel && dg) {
        const objs = [];
        dg.traverse(c => { if (c.isMesh && c.userData.dev) objs.push(c); });
        const h = ray.intersectObjects(objs, false)[0];
        if (h && h.object.userData.dev) { dsel = h.object.userData.dev; hl(); ui(); return; }
      }
      const clickable = roomM.filter(m => m.visible);
      const h = ray.intersectObjects(clickable, false)[0];
      if (h && h.object.userData.room && h.object.userData.room !== sel) enter(h.object.userData.room);
    }
    function enter(r) {
      if (!isRoomAllowed(r)) return;
      sel = r; dsel = null; buildDevs(r);
      if (r.isLift) {
        goal.t.set(r.pos.x, lift.y + 1.15, r.pos.z);
        goal.rad = 4.2;
        cur.th = -0.18;
        cur.ph = 1.24;
        if (lift.serviceOn && lift.state === 'IDLE' && lift.doorOpen < 0.5) {
          lift.state = 'DOOR_OPENING';
          lift.waitTimer = 4.5;
        }
      } else {
        goal.t.copy(r.pos).add(new THREE.Vector3(0, -.1, 0));
        goal.rad = (r.isParking || r.isSuperShop) ? 16.5 : r.isRoof ? 18.5 : r.isGateZone ? 15.5 : r.isGym ? 13.5 : r.isStair ? 16.5 : r.isWashroom ? 4.0 : r.isPumpRoom ? 5.0 : 8.2;
        cur.th = r.isStair || r.isPumpRoom ? 0.45 : (r.row === 'back' || r.isWashroom) ? 2.85 : .32;
        cur.ph = r.isRoof ? 0.85 : 1.18;
      }
      paint(); ui();
      refreshMlForecastCache();
    }
    function leave() { sel = null; dsel = null; buildDevs(null); goal.t.set(0, 5.8, -1.5); goal.rad = 33; cur.th = .48; cur.ph = 1.08; paint(); ui(); refreshMlForecastCache(); }
    $('back').onclick = leave;

    /* =========================================================================
       7. CHARTS & SIDE PANEL UI
       ========================================================================= */
    function donut(id, parts) {
      const tot = parts.reduce((s, p) => s + p[1], 0) || 1; let a = -Math.PI / 2, o = '<svg viewBox="0 0 120 120" class="dn" role="img" aria-label="Energy by device">';
      const X = (r, t) => (60 + r * Math.cos(t)).toFixed(2), Y = (r, t) => (60 + r * Math.sin(t)).toFixed(2);
      parts.forEach(([n, v, c]) => {
        const f = v / tot, b = a + f * 2 * Math.PI;
        if (f > .999) o += `<circle cx="60" cy="60" r="44" fill="none" stroke="${c}" stroke-width="22"/>`;
        else if (f > 0) { const L = f > .5 ? 1 : 0; o += `<path d="M${X(55, a)} ${Y(55, a)}A55 55 0 ${L} 1 ${X(55, b)} ${Y(55, b)}L${X(33, b)} ${Y(33, b)}A33 33 0 ${L} 0 ${X(33, a)} ${Y(33, a)}Z" fill="${c}"/>`; }
        a = b;
      });
      o += `<text x="60" y="64" text-anchor="middle" class="dt">${tot.toFixed(2)} kWh</text></svg><div class="dl">` + parts.map(([n, v, c]) => `<div><i style="background:${c}"></i>${n} <b>${Math.round(v / tot * 100)}%</b></div>`).join('') + '</div>';
      $(id).innerHTML = `<div class="dw">${o}</div>`;
    }

    function draw(id, lines, n, labels, nowI) {
      const all = lines.flatMap(l => l[1]), mx = Math.max(...all) * 1.15 || 1, W = 320, H = 150, L = 40, B = 20, x = i => L + i * (W - L - 6) / (n - 1), y = v => H - B - v / mx * (H - B - 8); let o = '';
      [0, .5, 1].forEach(f => { const yy = y(mx * f); o += `<line class="gr" x1="${L}" x2="${W - 6}" y1="${yy}" y2="${yy}"/><text class="ax" x="${L - 4}" y="${yy + 3}" text-anchor="end">${Math.round(mx * f)}</text>`; });
      if (nowI != null) o += `<line class="nw" x1="${x(nowI)}" x2="${x(nowI)}" y1="6" y2="${H - B}"/>`;
      lines.forEach(([c, v, s]) => { o += `<polyline class="${c}" points="${v.map((q, i) => x(i + s).toFixed(1) + ',' + y(q).toFixed(1)).join(' ')}"/>`; });
      labels.forEach(([i, t]) => { o += `<text class="ax" x="${x(i)}" y="${H - 5}" text-anchor="middle">${t}</text>`; });
      $(id).innerHTML = o;
    }

    const alertsHtml = r => {
      const allowedNames = role === 'general' ? new Set(rooms.filter(isRoomAllowed).map(x => x.name)) : null;
      const a = alerts.filter(q => (!r || q.r === r.name) && (!allowedNames || allowedNames.has(q.r))).slice(0, 5);
      return a.length ? a.map(q => `<div class="al"><span>${q.t}</span>${r ? '' : q.r + ': '}${q.s}</div>`).join('') : '<p class="note">No alerts so far.</p>';
    };
    const devRow = (r, d) => {
      const k = K(r, d), v = hist[k][N - 1];
      const labelName = d === 'charger' ? `${DEV[d].n} (${phoneCount}x)` : DEV[d].n;
      const isDisabled = isReadOnlyRole() || (r.isLift && !lift.serviceOn);
      const isOn = !off[k] && !(r.isLift && !lift.serviceOn);
      const canIdle = isIdleCapable(d);
      const isIdle = canIdle && Boolean(idle[k]) && isOn;
      const idleBtn = canIdle
        ? `<button type="button" class="idle-btn" data-idle="${k}" aria-pressed="${isIdle}" aria-label="Idle ${DEV[d].n}" ${isDisabled || !isOn ? 'disabled' : ''}>Idle</button>`
        : '';
      return `<div class="dr${dsel === d ? ' on' : ''}" data-d="${d}"><i style="background:${DEV[d].c}"></i><b>${labelName}</b><span>${fmt(v)}</span><div class="dr-ctl">${idleBtn}<button class="sw" data-k="${k}" aria-pressed="${isOn}" aria-label="Switch ${DEV[d].n}" ${isDisabled ? 'disabled' : ''}></button></div></div>`;
    };

    function devCard(r, d) {
      const k = K(r, d), h = hist[k], v = h[N - 1], cfg = DEV[d];
      let rng = cfg.wMin ? `${cfg.min}-${cfg.max}W (Warm: ${cfg.wMin}-${cfg.wMax}W)` : `${cfg.min}-${cfg.max}W`;
      if (d === 'charger') rng = phoneCount > 0 ? `${cfg.min * phoneCount}-${cfg.max * phoneCount}W (${phoneCount} phones @ 30-45W)` : '0W (0 phones)';
      if (d === 'l_motor') rng = `Moving: ${cfg.min}-${cfg.max}W | Idle: ${cfg.idleMin}-${cfg.idleMax}W`;

      const phoneSelector = d === 'charger' ? `
        <div class="pctl">
          <span style="font-size:12px;font-weight:700">Phones on table:</span>
          <div class="pbtns">
            ${[0, 1, 2, 3].map(n => `<button type="button" class="pbtn${phoneCount === n ? ' on' : ''}" data-phones="${n}" ${isReadOnlyRole() ? 'disabled' : ''}>${n}</button>`).join('')}
          </div>
        </div>` : '';

      const devStatus = (!lift.serviceOn && r.isLift)
        ? 'Closed'
        : off[k]
          ? 'Off'
          : (isIdleCapable(d) && idle[k]) || (d === 'l_motor' && lift.state === 'IDLE')
            ? 'Idle'
            : v > 0
              ? 'Active'
              : 'Idle';
      return `<div class="dc"><b>${cfg.n}</b> <span class="note">Range: ${rng}</span>
      <div class="kp"><div><span>Status</span><b>${devStatus}</b></div><div><span>Now</span><b>${fmt(v)}</b></div><div><span>Today</span><b>${ek[k].toFixed(3)} kWh</b></div></div>
      ${phoneSelector}
      <svg id="dcs" viewBox="0 0 320 150" role="img" aria-label="Live sensor trend" style="margin-top:8px"></svg><p class="note">Live micro-fluctuation (watts)${isReadOnlyRole() ? ' — View only.' : ''}</p></div>`;
    }

    function waterTankControlWidget() {
      const pumpKey = K(pumpRoom, 'sub_pump');
      const isRunning = waterSys.pumpOn && !off[pumpKey] && waterSys.levelL < waterSys.capacityL;
      const pct = Math.round((waterSys.levelL / waterSys.capacityL) * 100);
      return `
      <div class="lpanel">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div>
            <b>3000L Gazi Roof Tank &amp; 1.5 HP Pump</b>
            <div class="note">Pump Room (F1 Behind Stairs) → 5th Roof Tank</div>
          </div>
          <button type="button" class="sw" id="waterPumpSw" aria-pressed="${isRunning}" aria-label="Toggle 1.5 HP Submersible Pump" ${role !== 'manager' ? 'disabled' : ''}></button>
        </div>
        <div class="lstat">
          <span><b>Water Level:</b> ${Math.round(waterSys.levelL)} / 3000 L (${pct}%)</span>
          <span style="color:${isRunning ? 'var(--ac)' : 'var(--mu)'};font-weight:700">${isRunning ? 'Pumping Up ▲' : (waterSys.levelL >= waterSys.capacityL ? 'Tank Full' : 'Pump Off')}</span>
        </div>
        <div style="margin-top:6px;display:flex;justify-content:flex-end">
          <button type="button" class="pbtn" data-r="${pumpRoom.id}">Inspect 1.5 HP Pump Room</button>
        </div>
      </div>`;
    }

    function liftControlWidget() {
      const statusText = !lift.serviceOn
        ? 'CLOSED'
        : lift.state === 'MOVING'
          ? `Moving to ${floorNameShort(lift.targetFloor)}`
          : (lift.state === 'DOOR_OPENING' || lift.state === 'WAITING')
            ? `Door Open • ${floorNameShort(lift.curFloor)}`
            : `Ready • ${floorNameShort(lift.curFloor)}`;

      return `
      <div class="lpanel">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <div>
            <b>Central Lift Service Control (B1–F5)</b>
            <div class="note">Motor: 3500–5000W • Vertical Wall Fan + Light</div>
          </div>
          <button type="button" class="sw" id="liftPowerSw" aria-pressed="${lift.serviceOn}" aria-label="Toggle Lift Service" ${role !== 'manager' ? 'disabled' : ''}></button>
        </div>

        ${!lift.serviceOn ? `<div class="lclosed">⚠️ Lift services closed for now.</div>` : `
          <div class="lstat">
            <span><b>Cabin:</b> ${floorNameShort(lift.curFloor)}</span>
            <span style="color:var(--ac);font-weight:700">${statusText}</span>
          </div>
          ${lift.callNotice ? `<div class="note" style="margin-top:4px;color:var(--ac)">• ${lift.callNotice}</div>` : ''}
        `}

        <div class="lgrid">
          <div class="lbox">
            <h4>Outside Hall Call (B1–F5)</h4>
            <div class="pbtns" style="flex-direction:column;gap:4px">
              ${[4, 3, 2, 1, 0, -1].map(f => `
                <div style="display:flex;align-items:center;justify-content:space-between;font-size:12px">
                  <span>${floorNameShort(f)}</span>
                  <div style="display:flex;gap:3px">
                    ${f < 4 ? `<button type="button" class="pbtn" data-hall="${f}">▲</button>` : ''}
                    ${f > -1 ? `<button type="button" class="pbtn" data-hall="${f}">▼</button>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="lbox">
            <h4>Inside Cabin Buttons</h4>
            <div class="note" style="margin-bottom:6px">Select floor (B1–F5):</div>
            <div class="pbtns" style="display:grid;grid-template-columns:1fr 1fr;gap:5px">
              ${[-1, 0, 1, 2, 3, 4].map(f => `
                <button type="button" class="pbtn${lift.curFloor === f && lift.serviceOn ? ' on' : ''}" data-cabin="${f}">
                  ${f === -1 ? 'B1' : 'Floor ' + (f + 1)}
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      </div>`;
    }


    function buildForecastRows(baseWatts, stepMinutes = 60, count = 6) {
      const rows = [];
      const startMin = Math.floor(sm);
      for (let i = 1; i <= count; i++) {
        const futMin = (startMin + i * stepMinutes) % 1440;
        const h = futMin / 60;
        const peakFactor = (h >= 12 && h <= 16) ? 1.16 : (h >= 18 && h <= 22.5) ? 1.24 : (h >= 1 && h < 6) ? 0.76 : 1.0;
        const wave = 1 + 0.05 * Math.sin((i * 1.1) + (startMin / 120));
        const predW = Math.max(0, baseWatts * peakFactor * wave);
        const predKwh = (predW * (stepMinutes / 60)) / 1000;
        const predCost = predKwh * TARIFF;
        const hh = String(Math.floor(futMin / 60)).padStart(2, '0');
        const mm = String(Math.floor(futMin % 60)).padStart(2, '0');
        const levelClass = predW > 4500 ? 'b-hi' : predW > 1800 ? 'b-md' : 'b-ok';
        const levelText = predW > 4500 ? 'Peak' : predW > 1800 ? 'Moderate' : 'Normal';
        rows.push({
          slot: `${hh}:${mm}`,
          watts: predW,
          kwh: predKwh,
          cost: predCost,
          levelClass,
          levelText
        });
      }
      return rows;
    }

    let latestMlForecast = null;
const tariffRate = typeof TARIFF !== "undefined" ? Number(TARIFF) : 10;

async function refreshMlForecastCache() {
  if (destroyed) return;
  try {
    const qs = new URLSearchParams({ building_id: BUILDING_ID });
    if (sel) {
      qs.set('floor_no', String(sel.f));
      qs.set('room_ids', sel.name.replace(/\s+/g, '_'));
    } else if (role === 'general' && assignedFloor !== null) {
      qs.set('floor_no', String(assignedFloor));
      if (assignedFloor === 0) qs.set('room_ids', 'Super_Shop_101');
    }
    const tzOffsetHours = -(new Date().getTimezoneOffset() / 60);
    qs.set('tz_offset_hours', String(tzOffsetHours));
    const res = await fetch(`${FORECAST_API}?${qs.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    latestMlForecast = await res.json();
    if (!destroyed && $('appShell') && !$('appShell').hidden) {
      ui();
    }
  } catch (err) {
    console.warn("ML forecast fetch fallback:", err.message);
  }
}

refreshMlForecastCache();
trackInterval(refreshMlForecastCache, 15000);

function aiForecastBlock(titleText, currentWatts) {
  const fallbackRows = buildForecastRows(currentWatts, 60, 6);
  const fc = latestMlForecast?.forecasts || {};
  const fc1h = Array.isArray(fc["1h"]) ? fc["1h"] : [];
  const fc24h = Array.isArray(fc["24h"]) ? fc["24h"] : [];
  const fc7d = Array.isArray(fc["7d"]) ? fc["7d"] : [];

  const next1hW = fc1h.length
    ? Number(fc1h[0].predicted_power_watts ?? currentWatts)
    : (fallbackRows[0]?.watts || 0);

  const next6hKwh = fc1h.length
    ? fc1h.slice(0, 6).reduce((s, r) => s + Number(r.predicted_energy_kwh ?? 0), 0)
    : fallbackRows.reduce((s, r) => s + r.kwh, 0);

  const avg7dW = fc7d.length
    ? fc7d.reduce((s, r) => s + Number(r.predicted_power_watts ?? currentWatts), 0) / fc7d.length
    : Number(currentWatts) * 1.05;

  const estMonthlyKwh = ((avg7dW * 1.05) * 24 * 30) / 1000;
  const estMonthlyTk = estMonthlyKwh * tariffRate;

  const rows = fc24h.length
    ? fc24h.slice(0, 6).map((item) => {
        const dt = new Date(item.recorded_at);
        const slot = Number.isNaN(dt.getTime()) ? "--:--" : dt.toTimeString().slice(0, 5);
        const watts = Number(item.predicted_power_watts ?? currentWatts);
        const kwh = Number(item.predicted_energy_kwh ?? 0);
        const cost = kwh * tariffRate;
        const isHigh = watts > 2000;
        return {
          slot,
          watts,
          kwh,
          cost,
          levelClass: isHigh ? "high" : "ok",
          levelText: isHigh ? "High" : "Normal",
        };
      })
    : fallbackRows;

  const modelBadge = latestMlForecast?.model_used
    ? `${latestMlForecast.model_used} · ${latestMlForecast.history_points_used ?? 0} history rows`
    : "Schedule-based estimate · ML API unavailable";

  const val = latestMlForecast?.validation;
  const hasValidation = Boolean(val?.evaluated);
  const validationStateText = hasValidation
    ? `Evaluated · ${val.sample_count} pts`
    : 'Validation pending';
  const validationStateStyle = hasValidation
    ? ' style="color:var(--ok);border-color:color-mix(in srgb,var(--ok) 40%,transparent);background:color-mix(in srgb,var(--ok) 10%,transparent)"'
    : '';
  const maeDisplay = hasValidation && Number.isFinite(Number(val.mae_watts))
    ? `${Number(val.mae_watts).toFixed(1)} W`
    : 'Not evaluated';
  const rmseDisplay = hasValidation && Number.isFinite(Number(val.rmse_watts))
    ? `${Number(val.rmse_watts).toFixed(1)} W`
    : 'Not evaluated';
  const wapeDisplay = hasValidation && Number.isFinite(Number(val.wape_pct))
    ? `${Number(val.wape_pct).toFixed(2)}%`
    : 'Not evaluated';
  const validationFoot = hasValidation
    ? `Evaluated on the latest 20% time-based holdout window (${val.sample_count} actual vs. predicted readings).`
    : 'These values are intentionally not estimated from simulated forecast output. They can be populated after a time-based holdout test using actual-versus-predicted readings.';

  const validationPanel = (String(titleText).startsWith('Whole Building') || role === 'general') ? `
    <section class="model-validation" aria-label="Forecast model validation metrics">
      <div class="model-validation-head"><div><b>Forecast Model Performance</b><p>Accuracy metrics computed from historical predictions matched with actual measured consumption.</p></div><span class="validation-state"${validationStateStyle}>${validationStateText}</span></div>
      <div class="validation-grid">
        <article><span>MAE</span><strong>${maeDisplay}</strong><small>Mean Absolute Error · W</small></article>
        <article><span>RMSE</span><strong>${rmseDisplay}</strong><small>Root Mean Squared Error · W</small></article>
        <article><span>WAPE</span><strong>${wapeDisplay}</strong><small>Weighted Absolute Percentage Error</small></article>
      </div>
      <p class="validation-foot">${validationFoot}</p>
    </section>` : '';

  return `
  <div class="ai-card" id="forecastSection">
    <div class="ai-head">
      <div>
        <b>Energy Consumption Forecast</b>
        <div class="note">${titleText} · Forecast horizon and projected electrical demand</div>
      </div>
      <span class="ai-pill">${modelBadge}</span>
    </div>
    <div class="ai-kpis">
      <div class="ai-kpi"><span>Next Interval Demand</span><b>${fmt(next1hW)}</b></div>
      <div class="ai-kpi"><span>Next 30 Min Energy</span><b>${next6hKwh.toFixed(2)} kWh</b></div>
      <div class="ai-kpi"><span>Indicative Monthly Cost</span><b>Tk ${Math.round(estMonthlyTk).toLocaleString()}</b></div>
    </div>
    <div class="ai-tbl-wrap">
      <table class="ai-tbl">
        <thead>
          <tr><th>Time</th><th>Forecast Power</th><th>Forecast Energy</th><th>Est. Cost</th><th>Demand Level</th></tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr>
              <td><b>${r.slot}</b></td>
              <td>${fmt(r.watts)}</td>
              <td>${r.kwh.toFixed(3)} kWh</td>
              <td>Tk ${r.cost.toFixed(2)}</td>
              <td class="${r.levelClass}">${r.levelText}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    ${validationPanel}
  </div>`;
}

    function updateDashboardOverview(tw, bSummary, zoneCount = rooms.length) {
      const kpis = $('dashKpis');
      if (!kpis) return;
      const activeRooms = zoneCount;
      kpis.innerHTML = `
        <article class="dash-kpi" style="--kpi-ac:#0f766e"><div class="k-label"><i class="k-icon">ϟ</i> Current Power Demand</div><strong>${fmt(tw)}</strong><small>Current calculated demand · Simulation</small></article>
        <article class="dash-kpi" style="--kpi-ac:#2563eb"><div class="k-label"><i class="k-icon">▥</i> Energy Today</div><strong>${bSummary.kwh.toFixed(2)} <small style="display:inline;font-size:12px">kWh</small></strong><small>Recorded in the daily energy ledger</small></article>
        <article class="dash-kpi" style="--kpi-ac:#d97706"><div class="k-label"><i class="k-icon">৳</i> Energy Cost Today</div><strong>৳ ${bSummary.costTk.toFixed(2)}</strong><small>Based on configured tariff</small></article>
        <article class="dash-kpi" style="--kpi-ac:#7c3aed"><div class="k-label"><i class="k-icon">⌂</i> Monitored Zones</div><strong>${activeRooms}</strong><small>Configured rooms and service areas</small></article>`;
      const clockEl = $('dashClock'); if (clockEl) clockEl.textContent = new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'});
    }

    function ui() {
      const S = $('side');
      const prevSideTop = S.scrollTop;
      const prevSideLeft = S.scrollLeft;
      const prevTbl = S.querySelector('.ai-tbl-wrap');
      const prevTblTop = prevTbl ? prevTbl.scrollTop : 0;
      const prevTblLeft = prevTbl ? prevTbl.scrollLeft : 0;
      if (!sel) {
        const scopedRooms = rooms.filter(isRoomAllowed);
        const tw = scopedRooms.reduce((s, r) => s + rw(r), 0);
        const bSummary = role === 'general'
          ? (() => {
              const totKwh = scopedRooms.reduce((sum, r) => sum + getTodaySummary(r.id ?? r.name, TARIFF).kwh, 0);
              return { kwh: Number(totKwh.toFixed(2)), costTk: Number((totKwh * TARIFF).toFixed(2)) };
            })()
          : getTodaySummary(null, TARIFF);
        updateDashboardOverview(tw, bSummary, scopedRooms.length);

        const filteredRooms = scopedRooms.filter(r => {
          if (r.isWashroom && role !== 'general') return false;
          const floorOk = fl === 'all' || r.f === fl || r.isStair || r.isLift;
          if (!floorOk) return false;
          if (r.isParking || r.isSuperShop || r.isStair || r.isLift || r.isRoof || r.isGateZone) return true;
          if (zoneFilter === 'all') return true;
          return r.row === zoneFilter;
        });
        const overviewTitle = role === 'general' && assignedFloor !== null
          ? `${GENERAL_FLOOR_NAMES[assignedFloor] || 'Assigned Floor'} Overview`
          : 'Whole building';
        const forecastTitle = role === 'general' && assignedFloor !== null
          ? (GENERAL_FLOOR_NAMES[assignedFloor] || 'Assigned Floor')
          : 'Whole Building (B1–F5 + Roof)';
        const zoneFilterTabs = role === 'general'
          ? (assignedFloor === 0 ? [] : [['all', 'All Zones'], ['mid', 'Middle Row'], ['back', 'Back Row']])
          : [['all', 'All Zones'], ['mid', 'Middle Row'], ['back', 'Back Row'], ['gym', '5th Gym']];
        S.innerHTML = `<div class="c"><h2>${overviewTitle}</h2><p class="note">360° Free Orbit (Left-Drag) &amp; Pan (Right-Drag / Shift+Drag) • ${clock()}</p><div class="kp"><div><span>Now</span><b>${fmt(tw)}</b></div><div><span>Today</span><b>${bSummary.kwh.toFixed(2)} kWh</b></div><div><span>Cost today</span><b>Tk ${bSummary.costTk.toFixed(2)}</b></div></div>
        ${role === 'general' ? '' : waterTankControlWidget()}
        ${liftControlWidget()}
        ${aiForecastBlock(forecastTitle, tw)}
        <h3 id="zonesSection">Equipment &amp; Zones</h3>
        ${zoneFilterTabs.length ? `<div class="fsub">
          ${zoneFilterTabs.map(([zf, lbl]) => `
            <button type="button" class="pbtn${zoneFilter === zf ? ' on' : ''}" data-zf="${zf}">${lbl}</button>
          `).join('')}
        </div>` : ''}
        <div class="rg">${filteredRooms.map(r => `<button class="rt" data-r="${r.id}" type="button"><i style="background:${col(rw(r))}"></i><b>${r.name}</b><span>${r.kind} • ${fmt(rw(r))}</span></button>`).join('')}</div>
        <h3 id="alertsSection">Alarms &amp; Events</h3>${alertsHtml()}</div>`;
      } else {
        const r = sel, w = rw(r);
        const rSummary = getTodaySummary(r.id ?? r.name, TARIFF);

        const quickPhoneBar = (r.devs.includes('charger')) ? `
          <div class="dc" style="margin-bottom:10px">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <div><b>Charging Station</b><div class="note">Phones charging (30-45W each)</div></div>
              <div class="pbtns">
                ${[0, 1, 2, 3].map(n => `<button type="button" class="pbtn${phoneCount === n ? ' on' : ''}" data-phones="${n}" ${isReadOnlyRole() ? 'disabled' : ''}>${n} 📱</button>`).join('')}
              </div>
            </div>
          </div>` : '';

        const linkedNav = r.washId != null ? `
          <div class="dc" style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div><b>Attached Washroom</b><div class="note">Private bath inside this back-row bedroom (Rear vent fan 2–4W, Light 5–8W, Geyser 1500–2800W)</div></div>
            <button type="button" class="pbtn on" data-r="${r.washId}">Open ${rooms[r.washId].name}</button>
          </div>` : r.isWashroom ? `
          <div class="dc" style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div><b>Private Attached Bedroom</b><div class="note">Exclusive access from ${rooms[r.parentBackId].name}</div></div>
            <div class="pbtns">
              <button type="button" class="pbtn on" data-r="${r.parentBackId}">Back to ${rooms[r.parentBackId].name}</button>
            </div>
          </div>` : '';

        const zoneNote = r.isParking
          ? `<p class="note" style="margin-top:6px">Open-cutaway Underground Basement Parking (<b>B1</b>) clearly visible from outside, served exclusively by dedicated <b>CAR ENTRY GATE &amp; RAMP ▼</b> (Far Left) and <b>CAR EXIT RAMP &amp; GATE ▲</b> (Far Right) with zero pedestrian crossing.</p>`
          : r.isSuperShop
            ? `<p class="note" style="margin-top:6px">1st-Floor <b>Super Shop 101</b> accessed directly via the central <b>PUBLIC ENTRY GATE 🚶⬆</b> and <b>PUBLIC EXIT GATE 🚶⬇</b> footbridge (completely isolated from underground car ramps), with Display Chiller, POS Checkout Counters, AC &amp; CCTV.</p>`
            : r.isGateZone
              ? `<p class="note" style="margin-top:6px"><b>2 Front Security CCTV Cameras</b> mounted on the left &amp; right corners of the 1st-floor roof monitoring all 4 separated gates (Car Entry, Public Entry, Public Exit &amp; Car Exit).</p>`
              : r.isRoof
                ? `<p class="note" style="margin-top:6px">5th-Floor Rooftop section with dedicated <b>Roof CCTV Camera</b> monitoring the rooftop perimeter and 3000L Gazi Tank.</p>`
                : r.isPumpRoom
                  ? `<p class="note" style="margin-top:6px">Dedicated Ground-Floor Pump Room behind the staircase with a visible <b>1.5 HP Submersible Pump (1500–2450W)</b> connected to a wall socket and rear pipeline feeding the 3000L Gazi Tank on the 5th roof.</p>`
                  : r.isGym
                    ? `<p class="note" style="margin-top:6px">5th-Floor Gymnasium spanning <b>6 rooms' area</b> with a <b>full-length front balcony</b>, Electric Treadmill, Exercise Bike, Vibration Plate, Squat Rack, Dumbbells, Lat Pulldown, Heavy Bag, Phone Charging Table, Light, AC &amp; CCTV.</p>`
                    : r.isStair
                      ? `<p class="note" style="margin-top:6px">Side staircase connecting all <b>5 floors all the way onto the 5th-floor roof</b>. Equipped with <b>5 Staircase LED Lights</b> (1 per floor).</p>`
                      : r.isLift
                        ? `<p class="note" style="margin-top:6px">Traction elevator serving <b>Basement B1 through Floor 5 (B1–F5)</b> (3500–5000W) with <b>Lift Cabin CCTV</b>, vertical wall fan &amp; cabin light.</p>`
                        : r.isWashroom
                          ? `<p class="note" style="margin-top:6px">Private attached bathroom with <b>High Commode</b>, <b>Rainfall Shower</b>, <b>Basin</b>, <b>Geyser (1500–2800W)</b>, <b>Rear Exterior Vent Fan (2–4W)</b> &amp; <b>Light (5–8W)</b>.</p>`
                          : r.row === 'mid'
                            ? `<p class="note" style="margin-top:6px">Middle-row suite (3.3m × 3.8m) with front balcony (flower pots + 5–8W light) and separated ceiling light &amp; fan.</p>`
                            : r.washId != null
                              ? `<p class="note" style="margin-top:6px">Back-row bedroom (3.3m × 3.8m) with private attached washroom along the rear wall.</p>`
                              : `<p class="note" style="margin-top:6px">Back-row suite (3.3m × 3.8m, equal to middle row).</p>`;

        const floorSub = r.f === -2 ? 'Basement B1' : r.isRoof ? '5th Floor Rooftop' : r.isGateZone ? '1st Floor Roof Perimeter' : r.f >= 0 ? 'Floor ' + (r.f + 1) : 'B1–F5 Shaft';

        S.innerHTML = `<div class="c"><h2>${r.name}<span class="tag">${r.kind}</span></h2><p class="note">${floorSub}, simulated time ${clock()}</p>
        ${zoneNote}
        ${linkedNav}
        <div class="kp"><div><span>Now</span><b>${fmt(w)}</b></div><div><span>Today</span><b>${rSummary.kwh.toFixed(2)} kWh</b></div><div><span>Cost today</span><b>Tk ${rSummary.costTk.toFixed(2)}</b></div></div>
        ${saved > 0 ? `<p class="note">Saved so far by switching devices off: ${saved.toFixed(3)} kWh (${tk(saved)})</p>` : ''}
        ${r.isPumpRoom ? waterTankControlWidget() : ''}
        ${r.isLift ? liftControlWidget() : ''}
        ${quickPhoneBar}
        <h3>Devices and sensors</h3>${r.devs.map(d => devRow(r, d)).join('')}${dsel ? devCard(r, dsel) : ''}
        <h3>Where today’s energy went</h3><div id="dn"></div>
        <h3>Zone power trend</h3><svg id="rc" viewBox="0 0 320 150" role="img" aria-label="Room power"></svg>
        ${aiForecastBlock(r.name, w)}
        <h3 id="alertsSection">Alarms &amp; Events</h3>${alertsHtml(r)}</div>`;
        donut('dn', r.devs.map(d => [DEV[d].n, ek[K(r, d)], DEV[d].c]));
        const p = rh(r); const pf = p.map((val, idx) => val * (1 + 0.08 * Math.sin(idx / 18))); draw('rc', [['pa', p, 0], ['pf', pf, N]], 2 * N, [[0, 'past'], [N - 1, 'now'], [2 * N - 1, 'forecast']], N - 1);
        if (dsel) draw('dcs', [['pa', hist[K(r, dsel)], 0]], N, [[0, 'past'], [N - 1, 'now']]);
      }
      const nextTbl = S.querySelector('.ai-tbl-wrap');
      if (nextTbl) {
        nextTbl.scrollTop = prevTblTop;
        nextTbl.scrollLeft = prevTblLeft;
      }
      S.scrollTop = prevSideTop;
      S.scrollLeft = prevSideLeft;
      $('crumb').textContent = sel ? `Building / ${sel.f === -2 ? 'Basement B1 / ' : sel.f >= 0 ? 'Floor ' + (sel.f + 1) + ' / ' : ''}${sel.name} (${sel.kind})` : 'Building';
      $('back').hidden = !sel;
      if (!$('dbModal').hidden) renderDbInspector();
    }

    /* =========================================================================
       8. LIVE DATABASE PAYLOAD GENERATOR / TELEMETRY INSPECTOR
       ========================================================================= */
    let dbLevel = 'device';

    function getFloorLabel(f) {
      if (f === -2) return 'Basement B1 (Parking)';
      if (f === 0) return role === 'general' ? 'Floor 1 (Super Shop 101)' : 'Floor 1 (Super Shop & Pump)';
      if (f === 1) return 'Floor 2';
      if (f === 2) return 'Floor 3';
      if (f === 3) return 'Floor 4';
      if (f === 4) return 'Floor 5 (Gym)';
      if (f === 5) return 'Roof';
      return 'Common (Vertical Shafts)';
    }

    function syncDbInspectorScope() {
      const fSel = $('dbFloorFilter');
      const bTab = document.querySelector('#dbLevelTabs [data-dblvl="building"]');
      const apiBar = document.querySelector('#dbModal .db-api-bar');
      if (bTab) bTab.hidden = role === 'general';
      if (apiBar) apiBar.hidden = role === 'general';
      if (role === 'general' && dbLevel === 'building') {
        dbLevel = 'device';
        document.querySelectorAll('#dbLevelTabs [data-dblvl]').forEach(b => b.classList.toggle('on', b.dataset.dblvl === 'device'));
      }
      if (fSel) {
        const prev = fSel.value;
        const allOpts = [
          ['all', 'All Floors'],
          ['-2', 'Basement B1 (Parking)'],
          ['0', 'Floor 1 (Super Shop & Pump)'],
          ['1', 'Floor 2'],
          ['2', 'Floor 3'],
          ['3', 'Floor 4'],
          ['4', 'Floor 5 (Gym)'],
          ['5', 'Roof (CCTV & Tank)'],
          ['-1', 'Common (Stairs & Lift)']
        ];
        const opts = role === 'general' && assignedFloor !== null
          ? [[String(assignedFloor), GENERAL_FLOOR_NAMES[assignedFloor] || `Floor ${assignedFloor + 1}`]]
          : allOpts;
        fSel.innerHTML = opts.map(([v, lbl]) => `<option value="${v}">${lbl}</option>`).join('');
        fSel.value = role === 'general' && assignedFloor !== null
          ? String(assignedFloor)
          : ([...fSel.options].some(o => o.value === prev) ? prev : 'all');
      }
      populateDbRoomDropdown();
    }

    function populateDbRoomDropdown() {
      const fVal = $('dbFloorFilter').value;
      const rSel = $('dbRoomFilter');
      const prev = rSel.value;
      const list = rooms.filter(r => isRoomAllowed(r) && (fVal === 'all' || String(r.f) === fVal));
      rSel.innerHTML = '<option value="all">All Rooms / Zones</option>' +
        list.map(r => `<option value="${r.id}">${r.name} (${r.kind})</option>`).join('');
      if ([...rSel.options].some(o => o.value === prev)) rSel.value = prev;
    }

    function buildDatabasePayload(forceFullBuilding = false) {
      const isoTime = new Date().toISOString();
      const simTime = clock();
      const fVal = forceFullBuilding ? 'all' : $('dbFloorFilter').value;
      const rVal = forceFullBuilding ? 'all' : $('dbRoomFilter').value;

      const filteredRooms = rooms.filter(r => {
        if (!forceFullBuilding && !isRoomAllowed(r)) return false;
        if (fVal !== 'all' && String(r.f) !== fVal) return false;
        if (rVal !== 'all' && String(r.id) !== rVal) return false;
        return true;
      });

      if (dbLevel === 'device') {
        const records = [];
        filteredRooms.forEach(r => {
          r.devs.forEach(d => {
            const k = K(r, d);
            const watts = +hist[k][N - 1].toFixed(2);
            const kwh = +ek[k].toFixed(4);
            const cost = +(kwh * TARIFF).toFixed(2);
            const isOff = !!off[k] || (r.isLift && !lift.serviceOn);
            const isIdle = !isOff && ((isIdleCapable(d) && !!idle[k]) || (d === 'l_motor' && lift.state === 'IDLE'));
            const status = isOff ? 'OFF' : isIdle ? 'IDLE' : watts > 0 ? 'ACTIVE' : 'IDLE';
            const rec = {
              timestamp: isoTime,
              sim_clock: simTime,
              building_id: 'BLD_ENERGY_TWIN_01',
              floor_no: r.f,
              floor_name: getFloorLabel(r.f),
              room_id: r.name.replace(/\s+/g, '_'),
              room_name: r.name,
              room_type: r.kind,
              device_id: d,
              device_name: DEV[d].n,
              status,
              power_watts: watts,
              energy_kwh: kwh,
              cost_bdt: cost
            };
            if (d === 'sub_pump') rec.telemetry = { tank_level_liters: Math.round(waterSys.levelL), tank_capacity_liters: waterSys.capacityL };
            if (d === 'l_motor') rec.telemetry = { lift_floor: floorNameShort(lift.curFloor), lift_state: lift.state };
            if (d === 'charger') rec.telemetry = { phones_connected: phoneCount };
            records.push(rec);
          });
        });
        return records;
      }

      if (dbLevel === 'room') {
        return filteredRooms.map(r => {
          const watts = +rw(r).toFixed(2);
          const kwh = +rk(r).toFixed(4);
          return {
            timestamp: isoTime,
            sim_clock: simTime,
            building_id: 'BLD_ENERGY_TWIN_01',
            floor_no: r.f,
            floor_name: getFloorLabel(r.f),
            room_id: r.name.replace(/\s+/g, '_'),
            room_name: r.name,
            room_type: r.kind,
            device_count: r.devs.length,
            active_devices: r.devs.filter(d => hist[K(r, d)][N - 1] > 0).length,
            total_power_watts: watts,
            total_energy_kwh: kwh,
            total_cost_bdt: +(kwh * TARIFF).toFixed(2)
          };
        });
      }

      if (dbLevel === 'floor') {
        const baseKeys = !forceFullBuilding && role === 'general' && assignedFloor !== null
          ? [assignedFloor]
          : [-2, 0, 1, 2, 3, 4, 5, -1];
        const floorKeys = baseKeys.filter(fk => fVal === 'all' || String(fk) === fVal);
        return floorKeys.map(fk => {
          const fRooms = filteredRooms.filter(r => r.f === fk);
          const watts = +fRooms.reduce((s, r) => s + rw(r), 0).toFixed(2);
          const kwh = +fRooms.reduce((s, r) => s + rk(r), 0).toFixed(4);
          return {
            timestamp: isoTime,
            sim_clock: simTime,
            building_id: 'BLD_ENERGY_TWIN_01',
            floor_no: fk,
            floor_name: getFloorLabel(fk),
            zone_count: fRooms.length,
            total_power_watts: watts,
            total_energy_kwh: kwh,
            total_cost_bdt: +(kwh * TARIFF).toFixed(2)
          };
        });
      }

      const scopeRooms = !forceFullBuilding ? rooms.filter(isRoomAllowed) : rooms;
      const totalWatts = +scopeRooms.reduce((s, r) => s + rw(r), 0).toFixed(2);
      const totalKwh = +scopeRooms.reduce((s, r) => s + rk(r), 0).toFixed(4);
      const totalSensors = scopeRooms.reduce((s, r) => s + r.devs.length, 0);
      return [{
        timestamp: isoTime,
        sim_clock: simTime,
        building_id: 'BLD_ENERGY_TWIN_01',
        building_name: 'VoltTwin AI — 3D Smart Building (B1–F5 + Roof)',
        total_zones: scopeRooms.length,
        total_device_sensors: totalSensors,
        rooftop_tank_liters: Math.round(waterSys.levelL),
        lift_current_floor: floorNameShort(lift.curFloor),
        building_total_watts: totalWatts,
        building_total_kwh: totalKwh,
        building_total_cost_bdt: +(totalKwh * TARIFF).toFixed(2)
      }];
    }

    function renderDbInspector() {
      const data = buildDatabasePayload();
      $('dbMetaCount').textContent = `${data.length} record${data.length === 1 ? '' : 's'} • Updated ${clock()}`;
      $('dbJsonOut').textContent = JSON.stringify(data.slice(0, 25), null, 2) + (data.length > 25 ? `\n// ... +${data.length - 25} more records (use JSON/CSV export for full dataset)` : '');

      const wrap = $('dbTableWrap');
      if (!data.length) {
        wrap.innerHTML = '<p class="note" style="padding:12px">No matching records for this filter.</p>';
        return;
      }

      if (dbLevel === 'device') {
        wrap.innerHTML = `<table class="db-tbl">
          <thead><tr><th>Floor</th><th>Room / Zone</th><th>Device</th><th>Status</th><th>Power (W)</th><th>Today (kWh)</th><th>Cost (Tk)</th></tr></thead>
          <tbody>${data.map(r => `<tr>
            <td>${r.floor_name}</td>
            <td><b>${r.room_name}</b></td>
            <td>${r.device_name}</td>
            <td style="font-weight:700;color:${r.status === 'ACTIVE' ? 'var(--ok)' : r.status === 'IDLE' ? 'var(--md)' : 'var(--mu)'}">${r.status}</td>
            <td>${r.power_watts.toFixed(1)} W</td>
            <td>${r.energy_kwh.toFixed(4)}</td>
            <td>Tk ${r.cost_bdt.toFixed(2)}</td>
          </tr>`).join('')}</tbody>
        </table>`;
      } else if (dbLevel === 'room') {
        wrap.innerHTML = `<table class="db-tbl">
          <thead><tr><th>Floor</th><th>Room / Zone</th><th>Type</th><th>Active Devices</th><th>Total Power (W)</th><th>Today (kWh)</th><th>Cost (Tk)</th></tr></thead>
          <tbody>${data.map(r => `<tr>
            <td>${r.floor_name}</td>
            <td><b>${r.room_name}</b></td>
            <td>${r.room_type}</td>
            <td>${r.active_devices} / ${r.device_count}</td>
            <td>${r.total_power_watts.toFixed(1)} W</td>
            <td>${r.total_energy_kwh.toFixed(4)}</td>
            <td>Tk ${r.total_cost_bdt.toFixed(2)}</td>
          </tr>`).join('')}</tbody>
        </table>`;
      } else if (dbLevel === 'floor') {
        wrap.innerHTML = `<table class="db-tbl">
          <thead><tr><th>Floor</th><th>Zones</th><th>Floor Power (W)</th><th>Today (kWh)</th><th>Floor Cost (Tk)</th></tr></thead>
          <tbody>${data.map(r => `<tr>
            <td><b>${r.floor_name}</b></td>
            <td>${r.zone_count}</td>
            <td>${r.total_power_watts.toFixed(1)} W</td>
            <td>${r.total_energy_kwh.toFixed(4)}</td>
            <td>Tk ${r.total_cost_bdt.toFixed(2)}</td>
          </tr>`).join('')}</tbody>
        </table>`;
      } else {
        const b = data[0];
        wrap.innerHTML = `<table class="db-tbl">
          <thead><tr><th>Building</th><th>Zones &amp; Sensors</th><th>Tank Water</th><th>Lift Pos</th><th>Total Power (W)</th><th>Today (kWh)</th><th>Total Bill (Tk)</th></tr></thead>
          <tbody><tr>
            <td><b>${b.building_name}</b></td>
            <td>${b.total_zones} Zones / ${b.total_device_sensors} Sensors</td>
            <td>${b.rooftop_tank_liters} / 3000 L</td>
            <td>${b.lift_current_floor}</td>
            <td><b>${b.building_total_watts.toFixed(1)} W</b></td>
            <td><b>${b.building_total_kwh.toFixed(4)} kWh</b></td>
            <td><b>Tk ${b.building_total_cost_bdt.toFixed(2)}</b></td>
          </tr></tbody>
        </table>`;
      }
    }

    $('openDbBtn').onclick = () => {
      populateDbRoomDropdown();
      $('dbModal').hidden = false;
      renderDbInspector();
    };
    $('closeDbBtn').onclick = () => { $('dbModal').hidden = true; };
    $('dbModal').onclick = e => { if (e.target === $('dbModal')) $('dbModal').hidden = true; };
    $('dbLevelTabs').onclick = e => {
      const btn = e.target.closest('[data-dblvl]');
      if (!btn) return;
      dbLevel = btn.dataset.dblvl;
      $('dbLevelTabs').querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
      renderDbInspector();
    };
    $('dbFloorFilter').onchange = () => { populateDbRoomDropdown(); renderDbInspector(); };
    $('dbRoomFilter').onchange = () => { renderDbInspector(); };

    $('copyJsonBtn').onclick = () => {
      const jsonStr = JSON.stringify(buildDatabasePayload(), null, 2);
      navigator.clipboard?.writeText(jsonStr);
      $('copyJsonBtn').textContent = '✓ Copied!';
      setTimeout(() => { $('copyJsonBtn').textContent = 'Copy JSON'; }, 1500);
    };

    $('dlJsonBtn').onclick = () => {
      const blob = new Blob([JSON.stringify(buildDatabasePayload(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `energy_twin_${dbLevel}_${Date.now()}.json`;
      a.click();
    };

    $('dlCsvBtn').onclick = () => {
      const rows = buildDatabasePayload();
      if (!rows.length) return;
      const keys = Object.keys(rows[0]).filter(k => k !== 'telemetry');
      const csv = [keys.join(','), ...rows.map(r => keys.map(k => JSON.stringify(r[k] ?? '')).join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `energy_twin_${dbLevel}_${Date.now()}.csv`;
      a.click();
    };

    $('dbTestPushBtn').onclick = async () => {
      const url = $('dbWebhookUrl').value.trim();
      const payload = buildDatabasePayload();
      if (!url) {
        $('dbPushStatus').textContent = `Simulated DB Insert OK (${payload.length} rows ready — enter API URL to send live HTTP POST)`;
        return;
      }
      $('dbPushStatus').textContent = 'Sending payload...';
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            building_id: BUILDING_ID,
            ledger_date: new Date().toISOString().slice(0, 10),
            records: payload,
            today_ledger: typeof getTodaySummary === 'function' ? getTodaySummary(null, TARIFF) : null
          })
        });
        const result = await res.json().catch(() => null);
        if (res.ok) {
          const insertedCount = result?.inserted ?? payload.length;
          $('dbPushStatus').textContent = `✓ Saved ${insertedCount} records to Supabase (HTTP ${res.status})`;
          refreshMlForecastCache();
        } else {
          $('dbPushStatus').textContent = `Server responded HTTP ${res.status}: ${result?.error || 'Error'}`;
        }
      } catch (err) {
        $('dbPushStatus').textContent = `Payload formatted (${payload.length} rows); endpoint unreachable from browser`;
      }
    };

       $('side').onclick = e => {
      if (e.target.closest('#waterPumpSw')) {
        if (role !== 'manager') return;
        const nextState = !(waterSys.pumpOn && !off[pumpKey]);
        syncWaterPumpState(nextState, true);
        paint(); vis(); ui();
        return;
      }
      const zfBtn = e.target.closest('[data-zf]');
      if (zfBtn) {
        zoneFilter = zfBtn.dataset.zf;
        saveUiStateToServer({ selectedZone: zoneFilter });
        ui();
        return;
      }
      if (e.target.closest('#liftPowerSw')) {
        if (role !== 'manager') return;
        lift.serviceOn = !lift.serviceOn;
        lastLocalSwitchMutationAt = Date.now();
        saveUiStateToServer({ liftServiceOn: lift.serviceOn });
        lift.callNotice = lift.serviceOn ? 'Lift service restored.' : 'Lift services closed for now.';
        if (!lift.serviceOn) {
          lift.queue = [];
          delete state[K(liftRoom, 'l_motor')];
          delete state[K(liftRoom, 'l_fan')];
          delete state[K(liftRoom, 'l_light')];
        }
        paint(); ui(); return;
      }
      const hallBtn = e.target.closest('[data-hall]');
      if (hallBtn) {
        requestLift(+hallBtn.dataset.hall, 'hall');
        return;
      }
      const cabBtn = e.target.closest('[data-cabin]');
      if (cabBtn) {
        requestLift(+cabBtn.dataset.cabin, 'cabin');
        return;
      }
      const pb = e.target.closest('[data-phones]');
      if (pb) {
        if (isReadOnlyRole() || pb.disabled) return;
        lastLocalSwitchMutationAt = Date.now();
        setPhoneCount(+pb.dataset.phones, true);
        if (sel && sel.devs.includes('charger')) {
          const k = K(sel, 'charger');
          delete state[k];
          hist[k][N - 1] = off[k] ? 0 : pw(sel, 'charger', sm, true);
        }
        vis(); ui(); return;
      }
      const idleBtn = e.target.closest('.idle-btn');
      if (idleBtn) {
        if (isReadOnlyRole() || idleBtn.disabled) return;
        const k = idleBtn.dataset.idle, [ri, d] = k.split('.');
        if (!off[k] && isIdleCapable(d)) {
          if (idle[k]) delete idle[k]; else idle[k] = 1;
          hist[k][N - 1] = pw(rooms[+ri], d, sm, true);
          try { localStorage.setItem('et_idle', JSON.stringify(idle)); } catch (x) {}
          lastLocalSwitchMutationAt = Date.now();
          saveUiStateToServer({ deviceIdleState: idle });
          paint(); vis(); ui();
        }
        return;
      }
      const sw = e.target.closest('.sw');
      if (sw) {
        if (isReadOnlyRole() || sw.disabled) return;
        const k = sw.dataset.k, [ri, d] = k.split('.');
        if (d === 'sub_pump') {
          syncWaterPumpState(Boolean(off[k]), true);
          paint(); vis(); ui(); return;
        }
        if (off[k]) {
          delete off[k];
        } else {
          off[k] = 1;
          delete idle[k];
        }
        hist[k][N - 1] = off[k] ? 0 : pw(rooms[+ri], d, sm, true);
        try {
          localStorage.setItem('et_off', JSON.stringify(off));
          localStorage.setItem('et_idle', JSON.stringify(idle));
        } catch (x) {}
        lastLocalSwitchMutationAt = Date.now();
        saveUiStateToServer({ deviceOffState: off, deviceIdleState: idle });
        paint(); vis(); ui(); return;
      }

      const dr = e.target.closest('[data-d]'); if (dr) { dsel = dr.dataset.d; hl(); ui(); return; }
      const rt = e.target.closest('[data-r]'); if (rt) enter(rooms[+rt.dataset.r]);
    };

    // Collapsible enterprise navigation: reuse the existing live dashboard sections and controls.
    (() => {
      const shell = document.getElementById('appShell');
      const toggle = document.getElementById('sidebarToggle');
      const mobileToggle = document.getElementById('mobileNavToggle');
      if (mobileToggle && shell) mobileToggle.addEventListener('click', () => {
        shell.classList.toggle('mobile-menu-open');
        mobileToggle.setAttribute('aria-expanded', shell.classList.contains('mobile-menu-open') ? 'true' : 'false');
        mobileToggle.setAttribute('aria-label', shell.classList.contains('mobile-menu-open') ? 'Close navigation' : 'Open navigation');
        mobileToggle.textContent = shell.classList.contains('mobile-menu-open') ? '✕' : '☰';
      });
      if (toggle && shell) toggle.addEventListener('click', () => {
        if (window.matchMedia('(max-width: 900px)').matches) {
          shell.classList.toggle('mobile-menu-open');
          toggle.setAttribute('aria-expanded', shell.classList.contains('mobile-menu-open') ? 'true' : 'false');
        } else {
          shell.classList.toggle('sidebar-collapsed');
          toggle.setAttribute('aria-expanded', shell.classList.contains('sidebar-collapsed') ? 'false' : 'true');
          toggle.setAttribute('aria-label', shell.classList.contains('sidebar-collapsed') ? 'Expand navigation' : 'Collapse navigation');
          toggle.title = shell.classList.contains('sidebar-collapsed') ? 'Expand navigation' : 'Collapse navigation';
        }
      });
      document.querySelectorAll('.sidebar-link[data-jump]').forEach(btn => {
        btn.addEventListener('click', () => {
          const target = document.getElementById(btn.dataset.jump);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          document.querySelectorAll('.sidebar-link').forEach(item => item.classList.toggle('active', item === btn));
          shell?.classList.remove('mobile-menu-open');
          if (mobileToggle) { mobileToggle.textContent = '☰'; mobileToggle.setAttribute('aria-expanded', 'false'); mobileToggle.setAttribute('aria-label', 'Open navigation'); }
        });
      });
      document.querySelectorAll('.sidebar-link[data-trigger]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (btn.dataset.trigger === 'userBtn' && typeof window.etOpenProfile === 'function') {
            window.etOpenProfile('info');
          } else {
            document.getElementById(btn.dataset.trigger)?.click();
          }
          document.querySelectorAll('.sidebar-link').forEach(item => item.classList.toggle('active', item === btn));
          shell?.classList.remove('mobile-menu-open');
          if (mobileToggle) { mobileToggle.textContent = '☰'; mobileToggle.setAttribute('aria-expanded', 'false'); mobileToggle.setAttribute('aria-label', 'Open navigation'); }
        });
      });
    })();

    /* Floor Filter, Role, Speed & Login/Logout */
    const fb = $('fl');
    function renderFloorFilters() {
      fb.innerHTML = '';
      const allFilters = [
        ['All floors', 'all'],
        ['Basement B1 (Parking)', -2],
        ['Floor 1 (Super Shop)', 0],
        ['Floor 2', 1],
        ['Floor 3', 2],
        ['Floor 4', 3],
        ['Floor 5 (Gym)', 4],
        ['Roof (CCTV & Tank)', 5]
      ];
      const activeFilters = role === 'general' && assignedFloor !== null
        ? allFilters.filter(([, fVal]) => fVal === assignedFloor)
        : allFilters;
      if (role === 'general' && assignedFloor !== null) {
        fl = assignedFloor;
      }
      activeFilters.forEach(([t, fVal], i) => {
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'pill' + ((fl === fVal || (i === 0 && fl === 'all')) ? ' on' : '');
        b.textContent = t;
        b.onclick = () => { fl = fVal; fb.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); paint(); ui(); };
        fb.appendChild(b);
      });
    }
    renderFloorFilters();
    $('role').onchange = e => { role = e.target.value; ui(); };

    /* ===== Auth: database-backed sign in, sign up + real email OTP, forgot password, profile ===== */
    (() => {
      const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
      const ROLE = { manager: 'Facility Manager', owner: 'Building Owner', general: 'General User' };
      const em = s => s.trim().toLowerCase(), okMail = s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
      const strength = p => (p.length >= 8) + (/[A-Z]/.test(p) && /[a-z]/.test(p)) + /\d/.test(p) + (/[^A-Za-z0-9]/.test(p) || p.length >= 12);
      const ini = n => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
      let me = null, tt;
      let pendingVerifyEmail = '';
      let pendingVerifyRole = 'manager';

      async function apiAuth(path, method = 'POST', body = null) {
        const res = await fetch(path, {
          method,
          headers: body !== null ? { 'Content-Type': 'application/json' } : undefined,
          body: body !== null ? JSON.stringify(body) : undefined,
          credentials: 'same-origin'
        });
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok && data?.ok !== false, status: res.status, data };
      }

      const updRemote = async (patch) => {
        if (!me) return;
        const r = await apiAuth('/api/v1/auth/me', 'PATCH', patch);
        if (r.ok && r.data?.user) {
          me = r.data.user;
        }
      };

      const toast = (m, bad) => { const t = $('toast'); t.textContent = m; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => { t.className = ''; }, 3400); };
      const fail = (f, m) => { const e = q('.err', f); if (e) { e.textContent = m; e.hidden = false; } f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); return false; };
      const busy = async (b, txt, fn) => { const o = b.textContent; b.disabled = true; b.textContent = txt; try { await fn(); } finally { b.disabled = false; b.textContent = o; } };
      const seg = (el, i) => el.style.setProperty('--i', i);
      qa('.auth-card form, #pfForm, #pwForm').forEach(f => f.addEventListener('input', () => { const e = q('.err', f); if (e) e.hidden = true; }));
      qa('[data-eye]').forEach(b => b.onclick = () => { const i = b.previousElementSibling; i.type = i.type === 'password' ? 'text' : 'password'; b.style.opacity = i.type === 'text' ? 1 : .7; });
      const meter = (inp, m) => $(inp).addEventListener('input', () => { const s = $(inp).value ? strength($(inp).value) : 0; $(m).dataset.s = s; q('em', $(m)).textContent = ['', 'Weak', 'Fair', 'Good', 'Strong'][s]; });
      meter('suPass', 'suM'); meter('fpP1', 'fpM'); meter('pwNew', 'pwM');

      /* hero */
      const hb = $('heroBars'); hb.innerHTML = ''; for (let i = 0; i < 18; i++) hb.appendChild(document.createElement('i'));
      const tick = () => { let t = 0; qa('i', hb).forEach(b => { const v = 20 + Math.random() * 80; b.style.height = v + '%'; t += v; }); $('liveKw').textContent = (t * 1.9).toFixed(1) + ' kW'; };
      tick(); trackInterval(() => { if (!destroyed && $('authGate') && !$('authGate').hidden) tick(); }, 1400);
      $('hero').onmousemove = e => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--mx', (e.clientX - r.left) + 'px'); e.currentTarget.style.setProperty('--my', (e.clientY - r.top) + 'px'); };

      /* views */
      const VIEWS = { login: 0, signup: 1 };
      function show(v) {
        qa('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + v));
        $('authTabs').hidden = v === 'forgot' || v === 'verify';
        if (v in VIEWS) { qa('#authTabs button').forEach((b, i) => b.classList.toggle('on', i === VIEWS[v])); seg($('authTabs'), VIEWS[v]); }
        if (v === 'forgot') fpStep(1);
      }
      qa('#authTabs button').forEach(b => b.onclick = () => show(b.dataset.v));
      qa('[data-go]').forEach(b => b.onclick = () => { if (b.dataset.go === 'login' && fp.n === 4) $('loginUser').value = fp.email || ''; show(b.dataset.go); });

      /* sign in */
      $('loginForm').onsubmit = async e => {
        e.preventDefault(); const f = e.target, mail = em($('loginUser').value), pass = $('loginPass').value;
        const selectedRole = $('loginRole') ? $('loginRole').value : 'any';
        if (!okMail(mail)) return fail(f, 'Enter a valid email address.');
        if (!pass) return fail(f, 'Enter your password.');
        await busy(q('.auth-submit', f), 'Signing in…', async () => {
          const r = await apiAuth('/api/v1/auth/login', 'POST', {
            email: mail,
            password: pass,
            selectedRole,
            rememberMe: $('loginRem').checked
          });
          if (!r.ok) {
            if (r.data?.requiresOtp) {
              pendingVerifyEmail = r.data.email || mail;
              if ($('verifyMail')) $('verifyMail').textContent = pendingVerifyEmail;
              if ($('verifyCode')) $('verifyCode').value = '';
              show('verify');
              toast(r.data.error || 'Please verify your email OTP.', true);
              return;
            }
            return fail(f, r.data?.error || 'Incorrect email or password.');
          }
          f.reset(); $('loginRem').checked = true; enter(r.data.user);
        });
      };

      /* sign up */
      const syncSignupFloorVisibility = () => {
        const wrap = $('suFloorWrap');
        if (wrap && $('suRole')) wrap.hidden = $('suRole').value !== 'general';
      };
      if ($('suRole')) $('suRole').addEventListener('change', syncSignupFloorVisibility);
      syncSignupFloorVisibility();

      $('signupForm').onsubmit = async e => {
        e.preventDefault(); const f = e.target, name = $('suName').value.trim(), mail = em($('suMail').value), p = $('suPass').value;
        const suRole = $('suRole').value;
        const suFloor = suRole === 'general' && $('suFloor') ? Number($('suFloor').value) : null;
        if (name.length < 2) return fail(f, 'Please enter your full name.');
        if (!okMail(mail)) return fail(f, 'Enter a valid email address.');
        if ($('suOrg').value.trim().length < 2) return fail(f, 'Please enter your organization name.');
        if (suRole === 'general' && ![0, 1, 2, 3].includes(suFloor)) return fail(f, 'Please select an assigned floor (1st–4th).');
        if (p.length < 8 || strength(p) < 2) return fail(f, 'Use 8+ characters mixing letters and numbers.');
        if (p !== $('suPass2').value) return fail(f, 'Passwords do not match.');
        if (!$('suTerms').checked) return fail(f, 'Please accept the terms of use.');
        await busy(q('.auth-submit', f), 'Sending OTP…', async () => {
          const r = await apiAuth('/api/v1/auth/signup', 'POST', {
            name,
            email: mail,
            phone: $('suPhone').value.trim(),
            org: $('suOrg').value.trim(),
            role: suRole,
            floor: suFloor,
            password: p
          });
          if (!r.ok) return fail(f, r.data?.error || 'Could not create account.');
          pendingVerifyEmail = mail;
          pendingVerifyRole = suRole;
          f.reset(); syncSignupFloorVisibility(); qa('.sm', f).forEach(m => { m.dataset.s = 0; q('em', m).textContent = ''; });
          if ($('verifyMail')) $('verifyMail').textContent = mail;
          if ($('verifyCode')) $('verifyCode').value = '';
          show('verify');
          if ($('verifyCode')) $('verifyCode').focus();
          toast('6-digit OTP sent to ' + mail);
        });
      };

      if ($('verifyOtpForm')) {
        $('verifyOtpForm').onsubmit = async e => {
          e.preventDefault();
          const f = e.target;
          const code = $('verifyCode').value.trim();
          if (!/^\d{6}$/.test(code)) return fail(f, 'Enter the 6-digit verification code.');
          await busy(q('.auth-submit', f), 'Verifying…', async () => {
            const r = await apiAuth('/api/v1/auth/verify-otp', 'POST', {
              email: pendingVerifyEmail,
              code,
              purpose: 'signup'
            });
            if (!r.ok) return fail(f, r.data?.error || 'Invalid or expired code.');
            f.reset();
            show('login');
            $('loginUser').value = pendingVerifyEmail;
            if ($('loginRole')) $('loginRole').value = pendingVerifyRole;
            $('loginPass').value = '';
            $('loginPass').focus();
            toast('Email verified! Please sign in to continue.');
          });
        };
      }

      if ($('verifyResend')) {
        $('verifyResend').onclick = async () => {
          if (!pendingVerifyEmail) return;
          const r = await apiAuth('/api/v1/auth/resend-otp', 'POST', { email: pendingVerifyEmail, purpose: 'signup' });
          toast(r.ok ? 'A new 6-digit OTP was sent to ' + pendingVerifyEmail : (r.data?.error || 'Failed to resend code'), !r.ok);
        };
      }

      /* forgot password */
      const fp = {};
      function fpStep(n) { fp.n = n; qa('.fstep').forEach(s => { s.hidden = s.id !== 'f' + n; }); qa('#fpDots i').forEach((d, i) => d.classList.toggle('on', i < n)); $('fpBack').hidden = n === 4; }
      $('fp1').onsubmit = async e => {
        e.preventDefault(); const f = e.target, mail = em($('fpMailIn').value);
        if (!okMail(mail)) return fail(f, 'Enter a valid email address.');
        await busy(q('.auth-submit', f), 'Sending…', async () => {
          const r = await apiAuth('/api/v1/auth/forgot/send', 'POST', { email: mail });
          if (!r.ok) return fail(f, r.data?.error || 'No account found with this email.');
          fp.email = mail; $('fpMail').textContent = mail;
          if ($('fpHint')) $('fpHint').textContent = 'Check your email inbox (or spam folder) for the 6-digit reset code.';
          $('fpCode').value = ''; fpStep(2);
        });
      };
      $('fpResend').onclick = async () => {
        if (!fp.email) return;
        const r = await apiAuth('/api/v1/auth/forgot/send', 'POST', { email: fp.email });
        toast(r.ok ? 'A new code was sent to ' + fp.email : (r.data?.error || 'Failed to resend code'), !r.ok);
      };
      $('fp2').onsubmit = async e => {
        e.preventDefault(); const f = e.target;
        const code = $('fpCode').value.trim();
        if (!/^\d{6}$/.test(code)) return fail(f, 'Enter the 6-digit code.');
        await busy(q('.auth-submit', f), 'Checking…', async () => {
          const r = await apiAuth('/api/v1/auth/verify-otp', 'POST', { email: fp.email, code, purpose: 'reset' });
          if (!r.ok) return fail(f, r.data?.error || 'Wrong or expired code.');
          fp.code = code;
          fpStep(3);
        });
      };
      $('fp3').onsubmit = async e => {
        e.preventDefault(); const f = e.target, p = $('fpP1').value;
        if (p.length < 8 || strength(p) < 2) return fail(f, 'Use 8+ characters mixing letters and numbers.');
        if (p !== $('fpP2').value) return fail(f, 'Passwords do not match.');
        await busy(q('.auth-submit', f), 'Updating…', async () => {
          const r = await apiAuth('/api/v1/auth/forgot/reset', 'POST', {
            email: fp.email,
            code: fp.code,
            newPassword: p
          });
          if (!r.ok) return fail(f, r.data?.error || 'Could not reset password.');
          f.reset(); $('fpM').dataset.s = 0; q('em', $('fpM')).textContent = ''; fpStep(4);
        });
      };

      /* enter / leave the app */
      function applyTheme(t) { const r = document.documentElement; if (t === 'auto') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', t); }
      function paintUser() {
        ['uAv', 'pfAv'].forEach(id => { const a = $(id); a.textContent = me.photo ? '' : ini(me.name); a.style.background = me.photo ? `center/cover no-repeat url("${me.photo}")` : `hsl(${me.hue} 55% 38%)`; });
        $('uName').textContent = me.name.split(' ')[0]; $('umName').textContent = me.name; $('umMail').textContent = me.email;
        $('pfTitle').textContent = me.name; $('pfSub').textContent = me.email + (me.org ? ' · ' + me.org : '');
        $('pfBadge').textContent = me.role === 'general' && me.floor != null ? `${ROLE[me.role]} · ${GENERAL_FLOOR_NAMES[Number(me.floor)] || ''}` : ROLE[me.role];
      }
      function enter(u, resume, fresh) {
        me = u;
        role = me.role;
        assignedFloor = me.role === 'general' && me.floor != null ? Number(me.floor) : null;
        if (role !== 'general') fl = 'all';
        sel = null; dsel = null;
        const roleLabel = role === 'general' && assignedFloor !== null
          ? `${ROLE[me.role]} (${GENERAL_FLOOR_NAMES[assignedFloor] || ''})`
          : ROLE[me.role];
        $('role').innerHTML = `<option value="${me.role}">${roleLabel}</option>`; $('role').value = me.role; $('role').disabled = true;
        renderFloorFilters();
        syncDbInspectorScope();
        applyTheme(me.theme); paintUser();
        $('authGate').hidden = true; $('appShell').hidden = false; rs(); paint(); ui();
        refreshMlForecastCache();
        toast((fresh ? 'Account created. Welcome, ' : resume ? 'Welcome back, ' : 'Signed in. Welcome, ') + me.name.split(' ')[0]);
        window.setTimeout(() => {
          if (!destroyed) pushHybridTelemetry('INITIAL_SYNC', 'Dashboard session active');
        }, 1200);
      }
      async function logout() {
        await apiAuth('/api/v1/auth/logout', 'POST', {}).catch(() => {});
        me = null; $('userMenu').hidden = true; $('pfModal').hidden = true; $('appShell').hidden = true; $('authGate').hidden = false; show('login'); toast('You have been signed out');
      }
      if ($('sidebarLogoutBtn')) $('sidebarLogoutBtn').onclick = () => logout();
      window.etAuthBoot = async () => {
        const r = await apiAuth('/api/v1/auth/me', 'GET', null).catch(() => ({ ok: false, data: null }));
        if (r.ok && r.data?.user) enter(r.data.user, true);
        else $('authGate').hidden = false;
      };


      /* user menu */
      $('userBtn').onclick = e => { e.stopPropagation(); $('userMenu').hidden = !$('userMenu').hidden; };
      trackListener(document, 'click', e => { if (!e.target.closest('.uwrap') && $('userMenu')) $('userMenu').hidden = true; });
      trackListener(document, 'keydown', e => { if (e.key === 'Escape') { if ($('userMenu')) $('userMenu').hidden = true; if ($('pfModal')) $('pfModal').hidden = true; } });
      $('userMenu').onclick = e => { const b = e.target.closest('[data-act]'); if (!b) return; $('userMenu').hidden = true; b.dataset.act === 'out' ? logout() : openProfile(b.dataset.act); };

      /* profile */
      const TABS = ['info', 'sec', 'act'], thSet = t => { qa('#pfTheme button').forEach((b, i) => b.classList.toggle('on', b.dataset.th === t)); seg($('pfTheme'), ['auto', 'light', 'dark'].indexOf(t)); };
      function pfTab(t) { qa('#pfTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); seg($('pfTabs'), TABS.indexOf(t)); qa('.pf-pane').forEach(p => p.classList.toggle('on', p.id === 't-' + t)); }
      function openProfile(t) {
        if (!me) return;
        paintUser(); $('pfName').value = me.name; $('pfPhone').value = me.phone; $('pfMail').value = me.email; $('pfOrg').value = me.org; $('pfRole').value = me.role; thSet(me.theme);
        const scopeEl = $('pfScope');
        if (scopeEl) {
          if (me.role === 'manager') {
            scopeEl.value = 'All 44 Zones (B1–Roof) · Full Device, Lift & Pump Control';
          } else if (me.role === 'owner') {
            scopeEl.value = 'All 44 Zones (B1–Roof) · Executive View-Only';
          } else {
            const flLabel = me.floor != null ? (GENERAL_FLOOR_NAMES[Number(me.floor)] || `Floor ${Number(me.floor) + 1}`) : 'Assigned Floor';
            scopeEl.value = `${flLabel} · Floor Device Control + Lift Use (No Lift/Pump Power)`;
          }
        }
        const d = x => x ? new Date(x).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '-';
        $('stSince').textContent = new Date(me.created).toLocaleDateString([], { dateStyle: 'medium' }); $('stLast').textContent = d(me.last); $('stCount').textContent = me.log.length;
        $('actList').innerHTML = me.log.length ? me.log.slice(0, 10).map(l => `<div class="al"><span>${d(l.t)}</span>${l.m}</div>`).join('') : '<p class="note">No activity yet.</p>';
        pfTab(t); $('pfModal').hidden = false;
      }
      window.etOpenProfile = openProfile;
      $('pfFile').onchange = e => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        if (!/^image\//.test(f.type)) return toast('Please choose an image file', true);
        const r = new FileReader();
        r.onload = () => { const im = new Image(); im.onload = async () => {
          const s = 256, c = document.createElement('canvas'); c.width = c.height = s; const k = Math.max(s / im.width, s / im.height), w = im.width * k, hh = im.height * k;
          c.getContext('2d').drawImage(im, (s - w) / 2, (s - hh) / 2, w, hh);
          await updRemote({ photo: c.toDataURL('image/jpeg', .85), logMessage: 'Profile photo updated' });
          paintUser(); toast('Profile photo updated');
        }; im.onerror = () => toast('Could not read that image', true); im.src = r.result; };
        r.readAsDataURL(f);
      };
      $('pfRm').onclick = async () => { if (!me?.photo) return; await updRemote({ photo: null, logMessage: 'Profile photo removed' }); paintUser(); toast('Photo removed'); };
      $('pfClose').onclick = () => { $('pfModal').hidden = true; };
      $('pfModal').onclick = e => { if (e.target === $('pfModal')) $('pfModal').hidden = true; };
      $('pfTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) pfTab(b.dataset.t); };
      $('pfTheme').onclick = async e => { const b = e.target.closest('[data-th]'); if (!b) return; thSet(b.dataset.th); applyTheme(b.dataset.th); await updRemote({ theme: b.dataset.th }); };
      $('pfForm').onsubmit = async e => {
        e.preventDefault(); const f = e.target, n = $('pfName').value.trim();
        if (n.length < 2) return fail(f, 'Name must be at least 2 characters.');
        await updRemote({ name: n, phone: $('pfPhone').value.trim(), logMessage: 'Profile updated' });
        role = me.role; $('role').value = me.role; paintUser(); ui(); toast('Profile saved');
      };
      $('pwForm').onsubmit = async e => {
        e.preventDefault(); const f = e.target, p = $('pwNew').value;
        if (p.length < 8 || strength(p) < 2) return fail(f, 'Use 8+ characters mixing letters and numbers.');
        if (p !== $('pwNew2').value) return fail(f, 'New passwords do not match.');
        const r = await apiAuth('/api/v1/auth/me', 'PATCH', { oldPassword: $('pwOld').value, newPassword: p });
        if (!r.ok) return fail(f, r.data?.error || 'Current password is incorrect.');
        if (r.data?.user) me = r.data.user;
        f.reset(); $('pwM').dataset.s = 0; q('em', $('pwM')).textContent = ''; toast('Password changed');
      };
      let delT; $('pfDel').onclick = async () => {
        const b = $('pfDel');
        if (b.dataset.sure) {
          clearTimeout(delT); delete b.dataset.sure; b.textContent = 'Delete account';
          await apiAuth('/api/v1/auth/me', 'DELETE', null);
          me = null; $('userMenu').hidden = true; $('pfModal').hidden = true; $('appShell').hidden = true; $('authGate').hidden = false; show('login');
          toast('Account deleted'); return;
        }
        b.dataset.sure = 1; b.textContent = 'Click again to confirm deletion'; delT = setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete account'; }, 4000);
      };
    })();

    let timer;
    const run = () => {
      clearInterval(timer);
      const spd = +$('spd').value;
      timer = setInterval(() => {
        sample(spd / 60);
        paint(); vis(); ui();
      }, 1000);
    };
    $('spd').onchange = run;

    let last = performance.now();
    function loop() {
      if (destroyed) return;
      rafId = requestAnimationFrame(loop);
      const tn = performance.now(), dt = Math.min(.1, (tn - last) / 1000);
      const k = 1 - Math.pow(.02, dt); last = tn;
      cur.t.lerp(goal.t, k); cur.rad += (goal.rad - cur.rad) * k; setCam();

      updateLiftPhysics(dt);
      if (liftCabin) {
        liftCabin.position.y = lift.y;
        if (sel && sel.isLift && (!drag || !drag.pan)) {
          goal.t.set(liftRoom.pos.x, lift.y + 1.15, liftRoom.pos.z);
        }
        const slideOffset = lift.doorOpen * 0.44;
        liftDoorL.position.x = -0.48 - slideOffset;
        liftDoorR.position.x = 0.48 + slideOffset;
        if (liftWallFanBlades && lift.serviceOn && !off[K(liftRoom, 'l_fan')]) {
          liftWallFanBlades.rotation.z += 0.28;
        }
      }

      const t = Date.now() / 1000;
      for (const d in dobj) {
        const o = dobj[d];
        if (o.bl && o.spin) {
          if (o.ventSpin) o.bl.rotation.z += .32;
          else if (o.wheelSpin) o.bl.rotation.x += .25;
          else o.bl.rotation.y += .22;
        }
        o.dot.scale.setScalar(1 + .25 * Math.sin(t * 4 + d.length));
      }

      const pumpRunning = waterSys.pumpOn && !off[K(pumpRoom, 'sub_pump')] && waterSys.levelL < waterSys.capacityL;
      pipeFlowPulses.forEach(p => {
        p.mesh.visible = pumpRunning;
        if (pumpRunning) {
          const u = (p.offset + t * 0.22) % 1;
          const dist = u * 34.65;
          if (dist < 1.0) {
            p.mesh.position.set(-10.2, 2.00, -5.25 - dist);
          } else if (dist < 15.9) {
            p.mesh.position.set(-10.2, 2.00 + (dist - 1.0), -6.25);
          } else if (dist < 32.5) {
            p.mesh.position.set(-10.2 + (dist - 15.9), 16.90, -6.25);
          } else {
            p.mesh.position.set(6.4, 16.90, -6.25 + (dist - 32.5));
          }
        }
      });

      if (bh) bh.update();
      R.render(scene, cam);
    }
   // --- HYBRID TELEMETRY SYNC (30s Periodic + Instant Switch/Idle Event) ---
let isUiStateReady = false;
const AUTO_DB_SYNC_ENABLED = true;
let lastLocalSwitchMutationAt = 0;

async function pushHybridTelemetry(eventType = 'PERIODIC_30S', eventDetail = null) {
  if (!AUTO_DB_SYNC_ENABLED || destroyed || !$('appShell') || $('appShell').hidden || !isUiStateReady) return;
  const prevLevel = dbLevel;
  dbLevel = 'device';
  const records = buildDatabasePayload(true).map(rec => ({
    ...rec,
    event_type: eventType,
    event_detail: eventDetail
  }));
  dbLevel = prevLevel;

  try {
    const res = await fetch(TELEMETRY_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        building_id: BUILDING_ID,
        ledger_date: getTodayKey(),
        records,
        today_ledger: typeof getTodaySummary === 'function' ? getTodaySummary(null, TARIFF) : null
      })
    });
    if (res.ok && !latestMlForecast?.data_available) {
      refreshMlForecastCache();
    }
  } catch (err) {
    console.warn('Telemetry sync fallback:', err.message);
  }
}

trackInterval(() => {
  if (!AUTO_DB_SYNC_ENABLED || destroyed || !$('appShell')) return;
  if (!$('appShell').hidden && isUiStateReady && typeof saveUiStateToServer === 'function') {
    saveUiStateToServer({
      waterTankLiters: Math.round(waterSys.levelL),
      waterPumpOn: waterSys.pumpOn
    });
  }
  pushHybridTelemetry('PERIODIC_30S', '30s interval sync');
}, 30000);


trackListener($('side'), 'click', e => {
  if (isReadOnlyRole()) return;
  if (e.target.closest('#waterPumpSw')) {
    if (role !== 'manager') return;
    const pumpKey = K(pumpRoom, 'sub_pump');
    const isNowOn = waterSys.pumpOn && !off[pumpKey];
    pushHybridTelemetry('SWITCH_TOGGLE', `water_pump -> ${isNowOn ? 'ON' : 'OFF'}`);
    return;
  }
  if (e.target.closest('#liftPowerSw')) {
    if (role !== 'manager') return;
    pushHybridTelemetry('LIFT_SERVICE', `lift_service -> ${lift.serviceOn ? 'ON' : 'OFF'}`);
    return;
  }
  const idleBtn = e.target.closest('.idle-btn');
  if (idleBtn && !idleBtn.disabled) {
    const key = idleBtn.dataset.idle || 'idle_switch';
    const isNowIdle = Boolean(idle[key]);
    pushHybridTelemetry('SWITCH_IDLE', `${key} -> ${isNowIdle ? 'IDLE' : 'ACTIVE'}`);
    return;
  }
  const sw = e.target.closest('.sw');
  if (sw && !sw.disabled) {
    const key = sw.dataset.k || sw.id || 'control_switch';
    const isNowOn = !off[key];
    pushHybridTelemetry('SWITCH_TOGGLE', `${key} -> ${isNowOn ? 'ON' : 'OFF'}`);
  }
});
    // STATE_API_BASE configured via API_CONFIG

    async function loadUiStateFromServer() {
      try {
        const res = await fetch(STATE_API_BASE);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        console.warn('UI state load fallback:', err.message);
        return null;
      }
    }

    async function saveUiStateToServer(patch) {
      try {
        const res = await fetch(STATE_API_BASE, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch)
        });
        if (!res.ok) return null;
        return await res.json();
      } catch (err) {
        console.warn('UI state save error:', err.message);
        return null;
      }
    }

    function applySharedUiState(saved, isInitial = false) {
      if (!saved || typeof saved !== 'object') return;
      let changed = false;

      if (isInitial && typeof saved.selectedZone === 'string' && saved.selectedZone.trim() !== '') {
        zoneFilter = saved.selectedZone;
      }

      const canApplySwitches = isInitial || Date.now() - lastLocalSwitchMutationAt > 1500;
      if (canApplySwitches && saved.deviceOffState && typeof saved.deviceOffState === 'object') {
        const nextOff = {};
        for (const [k, v] of Object.entries(saved.deviceOffState)) {
          if (v) nextOff[k] = 1;
        }
        if (JSON.stringify(nextOff) !== JSON.stringify(off)) {
          off = nextOff;
          try { localStorage.setItem('et_off', JSON.stringify(off)); } catch (e) {}
          rooms.forEach(r => r.devs.forEach(d => {
            const k = K(r, d);
            if (hist[k]) hist[k][N - 1] = off[k] ? 0 : pw(r, d, sm, true);
          }));
          changed = true;
        }
      }

      if (canApplySwitches && saved.deviceIdleState && typeof saved.deviceIdleState === 'object') {
        const nextIdle = {};
        for (const [k, v] of Object.entries(saved.deviceIdleState)) {
          if (v) nextIdle[k] = 1;
        }
        if (JSON.stringify(nextIdle) !== JSON.stringify(idle)) {
          idle = nextIdle;
          try { localStorage.setItem('et_idle', JSON.stringify(idle)); } catch (e) {}
          rooms.forEach(r => r.devs.forEach(d => {
            const k = K(r, d);
            if (hist[k]) hist[k][N - 1] = off[k] ? 0 : pw(r, d, sm, true);
          }));
          changed = true;
        }
      }

      if (typeof saved.liftServiceOn === 'boolean' && (isInitial || canApplySwitches)) {
        if (lift.serviceOn !== saved.liftServiceOn) {
          lift.serviceOn = saved.liftServiceOn;
          if (!lift.serviceOn) {
            lift.queue = [];
            lift.state = 'CLOSED';
          }
          changed = true;
        }
      }
      if (isInitial && Number.isFinite(Number(saved.liftFloor))) {
        const fNum = Math.trunc(Number(saved.liftFloor));
        if (fNum >= -1 && fNum <= 4) {
          lift.curFloor = fNum;
          lift.targetFloor = fNum;
          lift.y = fNum * 2.7 + 1.10;
        }
      }
      if (Number.isFinite(Number(saved.waterTankLiters)) && Number(saved.waterTankLiters) > 0 && isInitial) {
        waterSys.levelL = Math.min(waterSys.capacityL, Number(saved.waterTankLiters));
      }
      if (typeof saved.waterPumpOn === 'boolean' && (isInitial || canApplySwitches)) {
        if (isInitial || waterSys.pumpOn !== saved.waterPumpOn) {
          syncWaterPumpState(saved.waterPumpOn, false);
          changed = true;
        }
      } else if (isInitial) {
        syncWaterPumpState(!off[pumpKey] && waterSys.levelL < waterSys.capacityL, false);
      }

      if (Number.isFinite(Number(saved.phoneCount)) && (isInitial || canApplySwitches)) {
        const nextPhones = Number(saved.phoneCount);
        if (isInitial || nextPhones !== phoneCount) {
          setPhoneCount(nextPhones, false);
          changed = true;
        }
      }

      if (saved.dayLedger && typeof saved.dayLedger === 'object') {
        const today = getTodayKey();
        const serverKwh = Number(saved.dayLedger.buildingKwh);
        if (saved.dayLedger.date === today && Number.isFinite(serverKwh) && serverKwh >= 0) {
          if (dayLedger.date !== today || serverKwh > Number(dayLedger.buildingKwh || 0)) {
            dayLedger = {
              date: today,
              lastTickMs: Date.now(),
              buildingKwh: serverKwh,
              roomKwh:
                saved.dayLedger.roomKwh && typeof saved.dayLedger.roomKwh === 'object'
                  ? { ...saved.dayLedger.roomKwh }
                  : { ...dayLedger.roomKwh }
            };
            saveDayLedger();
            changed = true;
          }
        }
      }

      if (isInitial || changed) {
        paint();
        vis();
        ui();
      }
    }

    async function restoreSavedUiStateFromServer() {
  try {
    const saved = await loadUiStateFromServer();
    if (!saved) return;
    applySharedUiState(saved, true);
  } finally {
    isUiStateReady = true;
  }
}

trackInterval(async () => {
  if (destroyed || !$('appShell') || $('appShell').hidden || !isUiStateReady) return;
  const saved = await loadUiStateFromServer();
  if (saved && !destroyed) applySharedUiState(saved, false);
}, 2000);

trackInterval(() => {
  if (destroyed || !$('appShell') || $('appShell').hidden || !isUiStateReady) return;
  saveUiStateToServer({
    waterTankLiters: Math.round(waterSys.levelL),
    waterPumpOn: waterSys.pumpOn,
    dayLedger: {
      date: dayLedger.date,
      lastTickMs: dayLedger.lastTickMs,
      buildingKwh: dayLedger.buildingKwh,
      roomKwh: dayLedger.roomKwh
    }
  });
}, 3000);


    restoreSavedUiStateFromServer();

    paint(); ui(); run(); loop();
    window.etAuthBoot && window.etAuthBoot();

    return function cleanup() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (timer) clearInterval(timer);
      trackedIntervals.forEach(id => clearInterval(id));
      trackedCleanups.forEach(fn => { try { fn(); } catch (_) {} });
      try { R.dispose(); } catch (_) {}
      try { cv.remove(); } catch (_) {}
    };
  
}
