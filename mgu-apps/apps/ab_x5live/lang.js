'use strict';
/**
 * lang.js — Live BMW system language detector & trilingual dictionary (RO / RU / EN) for Node 8.
 *
 * Reads BMW iDrive's active language from:
 *   1. User override setting ('ro' | 'ru' | 'en') if not 'auto'
 *   2. bg.app.currentVehicleUnits.getLanguage() + 'changed' event (live switch without restart!)
 *   3. SOME/IP Vehicle.statusNewCurrentUnitsStatusExt fallback (RUMAENISCH / RUSSISCH / ENGLISCH)
 */

function normalizeLang(v) {
    if (!v) return null;
    const s = String(v).toLowerCase();
    if (s.indexOf('ru') === 0 || s.indexOf('russ') >= 0) return 'ru';
    if (s.indexOf('ro') === 0 || s.indexOf('rumaen') >= 0 || s.indexOf('roman') >= 0) return 'ro';
    if (s.indexOf('en') === 0 || s.indexOf('engl') >= 0) return 'en';
    return null;
}

const STR = {
    en: {
        // Common & Tabs
        tab_live: 'BMW Live', tab_brief: 'Briefing', tab_vami: 'Borders',
        // BMW Live main
        battery: 'Battery', range: 'Range', mileage: 'Mileage', last_sent: 'Last sent',
        last_trip: 'Last trip', this_trip: 'This trip', car: 'Car',
        km_electric: 'km electric', l_fuel: 'l fuel', kmh_now: 'km/h now',
        all_good: 'All good', no_trip: 'No trip yet since the car woke up',
        ago: 'ago', not_yet: 'not yet', waiting: 'waiting',
        sending_off: 'Sending is OFF (Settings)',
        not_cfg: 'Not configured: x5live.json is missing',
        unauth: 'The portal refused the token',
        portal_via: 'Portal via', last: 'last',
        hv_bat: 'High-voltage battery', power: 'Power', charging_for: 'Charging for', added: 'Added',
        connection: 'Connection', sent: 'Sent', next_15m: 'next update every 15 min',
        // HUD alerts
        b58_cold: 'B58 COLD', b58_sub_oil: 'Oil', b58_sub_water: 'Coolant', b58_avoid: 'avoid high RPM', b58_hint: 'COLD · LOW RPM',
        b58_status: 'B58 cold',
        b12_low: '12V BATTERY LOW', outside: 'outside',
        tpms_fl: 'FRONT LEFT TYRE', tpms_fr: 'FRONT RIGHT TYRE',
        tpms_rl: 'REAR LEFT TYRE', tpms_rr: 'REAR RIGHT TYRE',
        vs_pair: 'vs pair', low_press: 'low pressure',
        // Alerts
        door_open: 'A door is open', trunk_open: 'Tailgate open', hood_open: 'Bonnet open',
        window_open: 'A window is open', sunroof_open: 'Sunroof open',
        tyre_low: 'Low tyre pressure', tyre_uneven: 'Tyre pressures differ',
        battery12_low: '12V battery low', service_due: 'Service due', charge_error: 'Charging error',
        // Briefing
        meteo_title: 'CHISINAU WEATHER', bnm_title: 'BNM EXCHANGE RATES', anre_title: 'ANRE RATES TODAY',
        wind: 'Wind', precip: 'Precipitation',
        ice_warn: 'ICE / SLIPPERY RISK!', road_ok: 'ROAD OK  (no ice risk)',
        loading_wx: 'Loading weather...', no_wx: 'No weather data',
        petrol95: 'Petrol 95', home_elec: 'Home electricity', chart: 'Chart',
        updated: 'Updated', press_refresh: 'Refresh: Portal tile on Live',
        // Weather labels
        wx_clear: 'Clear', wx_partly: 'Partly cloudy', wx_cloudy: 'Cloudy', wx_fog: 'Fog',
        wx_drizzle: 'Drizzle', wx_rain: 'Rain', wx_snow: 'Snow', wx_showers: 'Showers', wx_storm: 'Storm', wx_var: 'Variable',
        // Borders
        vami_title: 'MOLDOVA <-> ROMANIA (CARS)', vami_rec: 'RECOMMENDATIONS & SCHENGEN',
        crossing: 'Crossing point', to_ro: 'To RO', to_md: 'To MD',
        best_ro: 'FASTEST TO RO', best_md: 'FASTEST TO MD',
        schengen_h: 'RO <-> BG <-> GR: Schengen', schengen_s: 'No passport control (Ruse bridge toll only)',
        loading_vami: 'Loading border wait times...', press_vami: 'Refresh: Portal tile on Live',
        // X5 Radar
        radar_alert: 'CAMERA ALERT', radar_active: 'ACTIVE MONITORING', radar_sys: 'SYSTEM & DATABASE',
        drum_liber: 'ALL CLEAR', wait_gps: 'WAITING FOR GPS', dir_lbl: 'Heading',
        nearest_cams: 'Nearest cameras nearby:', no_cam_near: 'No cameras within 1.8 km',
        slow_down: 'SLOW DOWN', cur_speed: 'Current speed',
        cams_unit: 'cameras MD/RO/BG/GR', warn_lbl: 'Warn', over_lbl: 'Over',
        src_lbl: 'Source', src_live: 'Tailscale Live', src_seed: 'Offline seed',
        cr_ok: 'Connected', cr_wait: 'Waiting',
        rear_prefix: 'REAR', avg_prefix: 'AVG', sector_lbl: 'ZONE',
        t_fixed: 'SPEED CAM', t_mobile: 'MOBILE CAM', t_redlight: 'RED-LIGHT CAM', t_stopline: 'STOP LINE',
        t_avg: 'AVG SPEED', t_bus: 'BUS LANE', t_traffic: 'TRAFFIC CAM', t_weight: 'WEIGHT CAM',
        hud_on: 'HUD', board_on: 'Cluster',
        no_gps_title: 'NO GPS SIGNAL', no_gps_sub: 'Alerts paused until fresh GPS fix',
        radar_off: 'RADAR OFF', radar_off_sub: 'Enable in Settings -> Radar service',
        updating_db: 'UPDATING', muted_lbl: 'Muted', mute_ok: 'Camera muted', mute_none: 'No active/nearby camera',
    },
    ro: {
        tab_live: 'BMW Live', tab_brief: 'Briefing', tab_vami: 'Vami',
        battery: 'Baterie', range: 'Autonomie', mileage: 'Odometru', last_sent: 'Trimis',
        last_trip: 'Ultima cursa', this_trip: 'Cursa curenta', car: 'Masina',
        km_electric: 'km electric', l_fuel: 'l benzina', kmh_now: 'km/h acum',
        all_good: 'Totul OK', no_trip: 'Nicio cursa de la pornire',
        ago: 'in urma', not_yet: 'inca nu', waiting: 'in coada',
        sending_off: 'Trimiterea e oprita (Setari)',
        not_cfg: 'Neconfigurat: lipseste x5live.json',
        unauth: 'Portalul a respins token-ul',
        portal_via: 'Portal prin', last: 'ultim',
        hv_bat: 'Baterie HV', power: 'Putere', charging_for: 'Incarca de', added: 'Adaugat',
        connection: 'Conexiune', sent: 'Trimis acum', next_15m: 'urmatorul update la 15 min',
        b58_cold: 'B58 RECE', b58_sub_oil: 'Ulei', b58_sub_water: 'Apa', b58_avoid: 'evita turatii mari', b58_hint: 'RECE · TURATII MICI',
        b58_status: 'B58 rece',
        b12_low: 'BATERIE 12V SCAZUTA', outside: 'afara',
        tpms_fl: 'ROATA STANGA FATA', tpms_fr: 'ROATA DREAPTA FATA',
        tpms_rl: 'ROATA STANGA SPATE', tpms_rr: 'ROATA DREAPTA SPATE',
        vs_pair: 'vs pereche', low_press: 'presiune mica',
        door_open: 'Usa deschisa', trunk_open: 'Portbagaj deschis', hood_open: 'Capota deschisa',
        window_open: 'Geam deschis', sunroof_open: 'Trapa deschisa',
        tyre_low: 'Presiune mica anvelopa', tyre_uneven: 'Diferenta presiune roti',
        battery12_low: 'Baterie 12V scazuta', service_due: 'Service necesar', charge_error: 'Eroare incarcare',
        meteo_title: 'METEO CHISINAU', bnm_title: 'CURS OFICIAL BNM', anre_title: 'TARIFE ANRE AZI',
        wind: 'Vant', precip: 'Precipitatii',
        ice_warn: 'ATENTIE POLEI / GHEATA!', road_ok: 'CAROSABIL OK  (fara risc polei)',
        loading_wx: 'Se incarca meteo...', no_wx: 'Fara date meteo',
        petrol95: 'Benzina 95', home_elec: 'Electricitate acasa', chart: 'Grafic',
        updated: 'Actualizat acum', press_refresh: 'Actualizare: tile-ul Portal din Acum',
        wx_clear: 'Senin', wx_partly: 'Partial innorat', wx_cloudy: 'Innorat', wx_fog: 'Ceata',
        wx_drizzle: 'Burnita', wx_rain: 'Ploaie', wx_snow: 'Ninsoare', wx_showers: 'Averse', wx_storm: 'Furtuna', wx_var: 'Variabil',
        vami_title: 'MOLDOVA <-> ROMANIA (TURISME)', vami_rec: 'RECOMANDARI & SCHENGEN',
        crossing: 'Punct de trecere', to_ro: 'Spre RO', to_md: 'Spre MD',
        best_ro: 'CEL MAI LIBER SPRE RO', best_md: 'CEL MAI LIBER SPRE MD',
        schengen_h: 'RO <-> BG <-> GR: Schengen', schengen_s: 'Fara control pasapoarte (doar taxa pod Ruse)',
        loading_vami: 'Se incarca timpii in vami...', press_vami: 'Actualizare: tile-ul Portal din Acum',
        radar_alert: 'ALERTA CAMERA', radar_active: 'MONITORIZARE ACTIVA', radar_sys: 'SISTEM & BAZA',
        drum_liber: 'DRUM LIBER', wait_gps: 'ASTEPTARE GPS', dir_lbl: 'Directie',
        nearest_cams: 'Cele mai apropiate camere:', no_cam_near: 'Nicio camera pe raza de 1.8 km',
        slow_down: 'REDUCETI VITEZA', cur_speed: 'Viteza curenta',
        cams_unit: 'camere MD/RO/BG/GR', warn_lbl: 'Avertizare', over_lbl: 'Prag',
        src_lbl: 'Sursa', src_live: 'Tailscale Live', src_seed: 'Offline seed',
        cr_ok: 'Conectat', cr_wait: 'In asteptare',
        rear_prefix: 'SPATE', avg_prefix: 'MEDIE', sector_lbl: 'SECTOR',
        t_fixed: 'RADAR FIX', t_mobile: 'RADAR MOBIL', t_redlight: 'CAM. SEMAFOR', t_stopline: 'STOP-LINIE',
        t_avg: 'VITEZA MEDIE', t_bus: 'BANDA BUS', t_traffic: 'TRAFIC', t_weight: 'CANTAR',
        hud_on: 'HUD', board_on: 'Bord',
        no_gps_title: 'FARA SEMNAL GPS', no_gps_sub: 'Alertele sunt oprite pana la receptia GPS',
        radar_off: 'RADAR OPRIT', radar_off_sub: 'Activeaza din Setari -> Radar service',
        updating_db: 'ACTUALIZARE', muted_lbl: 'Excluse', mute_ok: 'Camera exclusa', mute_none: 'Nicio camera activa/apropiata',
    },
    ru: {
        tab_live: 'BMW Live', tab_brief: 'Сводка', tab_vami: 'Граница',
        battery: 'Батарея', range: 'Запас хода', mileage: 'Пробег', last_sent: 'Отправка',
        last_trip: 'Прошлая поездка', this_trip: 'Текущая поездка', car: 'Автомобиль',
        km_electric: 'км на электро', l_fuel: 'л бензина', kmh_now: 'км/ч сейчас',
        all_good: 'Всё в норме', no_trip: 'Поездок пока не было',
        ago: 'назад', not_yet: 'ещё нет', waiting: 'в очереди',
        sending_off: 'Отправка выключена (Настройки)',
        not_cfg: 'Не настроено: нет x5live.json',
        unauth: 'Портал отклонил токен',
        portal_via: 'Портал через', last: 'посл.',
        hv_bat: 'ВВ батарея', power: 'Мощность', charging_for: 'Зарядка', added: 'Добавлено',
        connection: 'Связь', sent: 'Отправлено', next_15m: 'обновление каждые 15 мин',
        b58_cold: 'B58 ХОЛОДНЫЙ', b58_sub_oil: 'Масло', b58_sub_water: 'ОЖ', b58_avoid: 'без высоких оборотов', b58_hint: 'ХОЛОДНЫЙ · ДО 3000',
        b58_status: 'B58 холодный',
        b12_low: 'СЛАБАЯ АКБ 12V', outside: 'снаружи',
        tpms_fl: 'ПЕРЕДНЕЕ ЛЕВОЕ', tpms_fr: 'ПЕРЕДНЕЕ ПРАВОЕ',
        tpms_rl: 'ЗАДНЕЕ ЛЕВОЕ', tpms_rr: 'ЗАДНЕЕ ПРАВОЕ',
        vs_pair: 'от пары', low_press: 'низкое давление',
        door_open: 'Открыта дверь', trunk_open: 'Открыт багажник', hood_open: 'Открыт капот',
        window_open: 'Открыто окно', sunroof_open: 'Открыт люк',
        tyre_low: 'Низкое давление шин', tyre_uneven: 'Разница давления шин',
        battery12_low: 'Разряжена АКБ 12V', service_due: 'Требуется ТО', charge_error: 'Ошибка зарядки',
        meteo_title: 'ПОГОДА КИШИНЁВ', bnm_title: 'КУРС НБМ СЕГОДНЯ', anre_title: 'ТАРИФЫ ANRE',
        wind: 'Ветер', precip: 'Осадки',
        ice_warn: 'ОСТОРОЖНО: ГОЛОЛЁД!', road_ok: 'ДОРОГА В НОРМЕ (без гололёда)',
        loading_wx: 'Загрузка погоды...', no_wx: 'Нет данных о погоде',
        petrol95: 'Бензин 95', home_elec: 'Электричество дома', chart: 'График',
        updated: 'Обновлено', press_refresh: 'Обновить: плитка «Портал» на «Сейчас»',
        wx_clear: 'Ясно', wx_partly: 'Переменная', wx_cloudy: 'Облачно', wx_fog: 'Туман',
        wx_drizzle: 'Морось', wx_rain: 'Дождь', wx_snow: 'Снег', wx_showers: 'Ливень', wx_storm: 'Гроза', wx_var: 'Переменная',
        vami_title: 'МОЛДОВА <-> РУМЫНИЯ (ЛЕГКОВЫЕ)', vami_rec: 'РЕКОМЕНДАЦИИ И ШЕНГЕН',
        crossing: 'Пункт пропуска', to_ro: 'В RO', to_md: 'В MD',
        best_ro: 'БЫСТРЕЕ В РУМЫНИЮ', best_md: 'БЫСТРЕЕ В МОЛДОВУ',
        schengen_h: 'RO <-> BG <-> GR: Шенген', schengen_s: 'Без паспортного контроля (только мост Русе)',
        loading_vami: 'Загрузка очередей...', press_vami: 'Обновить: плитка «Портал» на «Сейчас»',
        radar_alert: 'КАМЕРА ВПЕРЕДИ', radar_active: 'АКТИВНЫЙ МОНИТОРИНГ', radar_sys: 'СИСТЕМА И БАЗА',
        drum_liber: 'ДОРОГА ЧИСТА', wait_gps: 'ОЖИДАНИЕ GPS', dir_lbl: 'Курс',
        nearest_cams: 'Ближайшие камеры рядом:', no_cam_near: 'Нет камер в радиусе 1.8 км',
        slow_down: 'СНИЗЬТЕ СКОРОСТЬ', cur_speed: 'Текущая скорость',
        cams_unit: 'камер MD/RO/BG/GR', warn_lbl: 'Дистанция', over_lbl: 'Порог',
        src_lbl: 'Источник', src_live: 'Tailscale Live', src_seed: 'Офлайн база',
        cr_ok: 'Подключен', cr_wait: 'Ожидание',
        rear_prefix: 'В СПИНУ', avg_prefix: 'СРЕД.', sector_lbl: 'УЧАСТОК',
        t_fixed: 'КАМЕРА', t_mobile: 'МОБИЛЬНАЯ', t_redlight: 'КАМ. СВЕТОФОР', t_stopline: 'СТОП-ЛИНИЯ',
        t_avg: 'СРЕД. СКОРОСТЬ', t_bus: 'ПОЛОСА', t_traffic: 'КОНТРОЛЬ ПДД', t_weight: 'ВЕСЫ',
        hud_on: 'HUD', board_on: 'Приборка',
        no_gps_title: 'НЕТ СИГНАЛА GPS', no_gps_sub: 'Оповещения приостановлены до приёма GPS',
        radar_off: 'РАДАР ВЫКЛЮЧЕН', radar_off_sub: 'Включите в Настройках -> Сервис радара',
        updating_db: 'ОБНОВЛЕНИЕ', muted_lbl: 'Скрыто', mute_ok: 'Камера скрыта', mute_none: 'Нет активной камеры рядом',
    },
};

function translateWeatherLabel(raw, lang) {
    const s = String(raw || '').toLowerCase();
    const d = STR[lang] || STR.en;
    if (s.indexOf('senin') >= 0 || s.indexOf('clear') >= 0) return d.wx_clear;
    if (s.indexOf('partial') >= 0) return d.wx_partly;
    if (s.indexOf('innorat') >= 0 || s.indexOf('cloud') >= 0) return d.wx_cloudy;
    if (s.indexOf('ceat') >= 0 || s.indexOf('fog') >= 0) return d.wx_fog;
    if (s.indexOf('burnit') >= 0 || s.indexOf('drizz') >= 0) return d.wx_drizzle;
    if (s.indexOf('ploa') >= 0 || s.indexOf('rain') >= 0) return d.wx_rain;
    if (s.indexOf('ninso') >= 0 || s.indexOf('snow') >= 0) return d.wx_snow;
    if (s.indexOf('avers') >= 0 || s.indexOf('shower') >= 0) return d.wx_showers;
    if (s.indexOf('furtun') >= 0 || s.indexOf('storm') >= 0) return d.wx_storm;
    return d.wx_var;
}

class LangManager {
    constructor(bg) {
        this.settings = bg && bg.settings;
        this.carLang = 'ro'; // sensible default until BMW reports system language
        this._attach(bg);
    }

    _attach(bg) {
        if (!bg) return;
        const setFrom = (raw) => {
            if (!raw) return;
            const n = normalizeLang(raw);
            this.carLang = n || 'en';
        };
        try {
            const cvu = bg.app && bg.app.currentVehicleUnits;
            if (cvu) {
                if (typeof cvu.getLanguage === 'function') setFrom(cvu.getLanguage());
                if (typeof cvu.on === 'function') {
                    cvu.on('changed', (u) => {
                        const raw = (u && (u.language || u.lang)) || (typeof cvu.getLanguage === 'function' ? cvu.getLanguage() : null);
                        if (raw) setFrom(raw);
                    });
                }
            }
        } catch (e) { /* */ }
        // Fallback: watch Vehicle.statusNewCurrentUnitsStatusExt (already in PLATFORM_PROXIES)
        try {
            if (bg.signals && bg.signals.watch) {
                Promise.resolve(bg.signals.watch('de.bmw.infotainment.vehicle.Vehicle', '1', {
                    statusNewCurrentUnitsStatusExt: (v) => {
                        if (!v || typeof v !== 'object') return;
                        setFrom(v.language || v.statusLanguage || v.displayLanguage);
                    },
                }, bg.log)).catch(() => {});
            }
        } catch (e) { /* */ }
    }

    current() {
        const pref = this.settings && typeof this.settings.get === 'function' ? this.settings.get('lang') : 'auto';
        if (pref === 'ro' || pref === 'ru' || pref === 'en') return pref;
        return this.carLang || 'en';
    }

    dict() {
        return STR[this.current()] || STR.en;
    }

    t(key) {
        const d = this.dict();
        return d[key] !== undefined ? d[key] : (STR.en[key] || key);
    }
}

module.exports = { LangManager, STR, normalizeLang, translateWeatherLabel };
