// Seuls les champs scalaires explicitement sélectionnés peuvent être publiés.
function select(source, fields) {
  const result = {};
  for (const key of fields.split(' ')) {
    const value = source?.[key];
    if (['string', 'number', 'boolean'].includes(typeof value)) result[key] = value;
  }
  return result;
}

function publicData(source) {
  const system = select(source.system, 'type manufacturer model motherboard chassis chassisManufacturer virtual');
  if (source.system?.battery) system.battery = select(source.system.battery,
    'health capacity cycleCount percent estimatedRuntime voltage status acConnected');
  const memory = select(source.memory, 'total usage free pagefile');
  memory.slots = (source.memory?.slots || []).map(s =>
    select(s, 'slot manufacturer partNum size clockSpeed type formFactor voltage'));
  const storage = {
    disks: (source.storage?.disks || []).map(d =>
      select(d, 'name type size vendor busType smartStatus temperature powerOnHours wear')),
    volumes: []
  };
  const windows = select(source.windows, 'edition displayVersion build arch fastStartup firewall vbs hvci');
  windows.events = select(source.windows?.events, 'bsod whea critical errors');
  return { data: {
    system, memory, storage, windows,
    bios: select(source.bios, 'vendor version releaseDate bootMode tpm secureBoot'),
    cpu: select(source.cpu, 'brand cores baseSpeed maxSpeed virtualization cacheL2 cacheL3 socket load temperature'),
    graphics: { gpus: (source.graphics?.gpus || []).map(g =>
      select(g, 'model vendor vram vramDynamic driverVersion driverDate currentMode status')) },
    displays: { screens: (source.displays?.screens || []).map(s =>
      select(s, 'model resolution refreshRate connection year size main')) }
  }};
}

function publicMeta(meta) {
  return { ...select(meta, 'date durationSec appVersion type'), id: 'public', isPublic: true };
}

module.exports = { publicData, publicMeta };
