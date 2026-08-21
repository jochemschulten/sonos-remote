/**
 * Browser-verificatie van het dagschema tegen een nep-Sonos.
 *
 * Serveer eerst de build:  cd dist && python3 -m http.server 4399
 * Draai dan:               node scripts/verify-schedule.mjs
 *
 * De SOAP-calls worden onderschept: ListAlarms geeft een groeiende lijst terug,
 * CreateAlarm/UpdateAlarm/DestroyAlarm worden geregistreerd zodat we kunnen
 * controleren wat de app naar de speaker zou sturen.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = process.env.VERIFY_URL || 'http://localhost:4399';
const OUT = 'builds/verify-schedule';
mkdirSync(OUT, { recursive: true });

const speakers = [
  { ip: '192.168.1.42', name: 'Kantoor', room: 'Kantoor', modelName: 'Sonos One', uuid: 'RINCON_AAAA01400' }
];
const seed = {
  speakers: JSON.stringify(speakers),
  selectedIp: '192.168.1.42',
  favoriteUrls: JSON.stringify(['https://icecast.omroep.nl/radio2-bb-mp3']),
  browseView: 'picker'
};

const sent = [];
let alarms = [];
let nextId = 40;

const envelope = (action, inner) =>
  `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:${action}Response>${inner}</u:${action}Response></s:Body></s:Envelope>`;

const field = (body, name) => body.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1] ?? '';

// De Sonos levert de alarmlijst escaped op, en ProgramMetaData zit daar zelf nóg
// een keer escaped in. Zonder die dubbele escaping klopt de nep-speaker niet.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '"');

function alarmListXml() {
  const items = alarms
    .map(
      (a) =>
        `&lt;Alarm ID="${a.id}" StartTime="${a.start}" Duration="${a.duration}" ` +
        `Recurrence="${a.recurrence}" Enabled="${a.enabled}" RoomUUID="RINCON_AAAA01400" ` +
        `ProgramURI="${a.uri}" ProgramMetaData="${esc(a.meta)}" PlayMode="NORMAL" ` +
        `Volume="${a.volume}" IncludeLinkedZones="0"/&gt;`
    )
    .join('');
  return envelope('ListAlarms', `<CurrentAlarmList>${items}</CurrentAlarmList>`);
}

function handleSoap(body) {
  if (body.includes('ListAlarms')) return alarmListXml();

  if (body.includes('<u:CreateAlarm')) {
    const id = String(nextId++);
    alarms.push({
      id,
      start: field(body, 'StartLocalTime'),
      duration: field(body, 'Duration'),
      recurrence: field(body, 'Recurrence'),
      enabled: field(body, 'Enabled'),
      uri: field(body, 'ProgramURI'),
      meta: field(body, 'ProgramMetaData'),
      volume: field(body, 'Volume')
    });
    sent.push({ action: 'CreateAlarm', start: field(body, 'StartLocalTime'), duration: field(body, 'Duration') });
    return envelope('CreateAlarm', `<AssignedID>${id}</AssignedID>`);
  }

  if (body.includes('<u:UpdateAlarm')) {
    const id = field(body, 'ID');
    const enabled = field(body, 'Enabled');
    alarms = alarms.map((a) =>
      a.id === id ? { ...a, enabled, duration: field(body, 'Duration'), start: field(body, 'StartLocalTime') } : a
    );
    sent.push({ action: 'UpdateAlarm', id, enabled, duration: field(body, 'Duration') });
    return envelope('UpdateAlarm', '');
  }

  if (body.includes('<u:DestroyAlarm')) {
    const id = field(body, 'ID');
    alarms = alarms.filter((a) => a.id !== id);
    sent.push({ action: 'DestroyAlarm', id });
    return envelope('DestroyAlarm', '');
  }

  return envelope('Generic', '');
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, serviceWorkers: 'block' });
const page = await ctx.newPage();

await page.addInitScript((s) => {
  for (const [k, v] of Object.entries(s)) localStorage.setItem('CapacitorStorage.' + k, v);
}, seed);

const deviceXml = `<?xml version="1.0"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device>
<friendlyName>192.168.1.42 - Sonos One</friendlyName><roomName>Kantoor</roomName>
<modelName>Sonos One</modelName><UDN>uuid:RINCON_AAAA01400</UDN></device></root>`;

await page.route('**/sonos-proxy/**', (route) => {
  const url = route.request().url();
  if (url.includes('device_description.xml')) {
    return route.fulfill({ status: 200, contentType: 'text/xml', body: deviceXml });
  }
  return route.fulfill({ status: 200, contentType: 'text/xml', body: handleSoap(route.request().postData() || '') });
});
await page.route('**/sonos-discover**', (r) =>
  r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ subnets: ['192.168.1'], found: speakers }) })
);

const shot = async (name) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log('shot', name);
};

const check = (label, ok) => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`);
  if (!ok) process.exitCode = 1;
};

await page.goto(URL, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);

// --- Wekker-tab openen ---
await page.getByText('Wekker', { exact: true }).first().click();
await page.waitForTimeout(600);
await shot('01-leeg');
check('dagschema-kaart staat boven de wekkers', await page.getByText('Dagschema · Kantoor').isVisible());
check('losse wekkers heten losse wekkers', await page.getByText('Losse wekkers · Kantoor').isVisible());

// --- Schema maken ---
await page.getByText('+ Schema maken').click();
await page.waitForTimeout(400);
const times = page.locator('.sr-sched-edit .sr-time');
check('starter geeft twee blokken', (await times.count()) === 2);

await times.nth(0).fill('07:05');
await times.nth(1).fill('18:00');
await page.waitForTimeout(300);
await shot('02-bewerken');

// --- Activeren ---
await page.getByText('Opslaan en activeren').click();
await page.waitForTimeout(900);
await shot('03-actief');

const creates = sent.filter((s) => s.action === 'CreateAlarm');
check('één wekker aangemaakt (stil blok maakt er geen)', creates.length === 1);
check('start 07:05:00', creates[0]?.start === '07:05:00');
check('duur loopt tot 18:00 = 10:55:00', creates[0]?.duration === '10:55:00');
check('titel heeft schema-prefix', (alarms[0]?.meta ?? '').includes('Schema ·'));
check('24-uursstrip zichtbaar', await page.locator('.sr-strip').isVisible());
check('schema-wekker staat niet in de losse lijst', !(await page.locator('.sr-alarm').first().isVisible().catch(() => false)));

// --- Blok toevoegen en opnieuw opslaan ---
await page.getByText('Schema bewerken').click();
await page.waitForTimeout(400);
await page.getByText('+ Blok toevoegen').click();
await page.waitForTimeout(300);
const times2 = page.locator('.sr-sched-edit .sr-time');
await times2.nth(1).fill('07:55');
await page.waitForTimeout(300);
await page.getByText('Opslaan', { exact: true }).click();
await page.waitForTimeout(900);
await shot('04-blok-erbij');

const afterEdit = sent.filter((s) => s.action === 'CreateAlarm');
check('tweede blok werd een extra wekker', afterEdit.length === 2);
const updated = sent.filter((s) => s.action === 'UpdateAlarm' && s.duration === '00:50:00');
check('eerste blok is bijgewerkt naar 50 minuten', updated.length >= 1);

// --- Uitzetten ---
await page.locator('ion-toggle').first().click();
await page.waitForTimeout(900);
await shot('05-uit');
const disabled = sent.filter((s) => s.action === 'UpdateAlarm' && s.enabled === '0');
check('uitzetten zet wekkers op enabled=0', disabled.length === 2);
check('uitzetten verwijdert geen wekkers', alarms.length === 2);

// --- Herinstallatie nabootsen: lokaal schema weg, speaker houdt de wekkers ---
await page.evaluate(() => {
  for (const k of Object.keys(localStorage)) {
    if (k.includes('schedule')) localStorage.removeItem(k);
  }
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(1500);
await page.getByText('Wekker', { exact: true }).first().click();
await page.waitForTimeout(1200);
await shot('06-teruggebouwd');

const rows = await page.locator('.sr-sched-row').count();
check('schema komt terug van de speaker na een lege installatie', rows >= 2);
check('teruggebouwd schema toont de zendernaam, niet de rauwe stream-URL',
  (await page.locator('.sr-sched-name').first().innerText()).trim() === 'NPO Radio 1');
check('teruggebouwd schema staat uit, want de wekkers stonden uit',
  (await page.getByText('Schema staat uit. De wekkers blijven bewaard.').count()) === 1);
check('er komen geen wekkers bij door het terugbouwen', alarms.length === 2);

await browser.close();
console.log('\nSOAP-verkeer:', JSON.stringify(sent, null, 1));
