const state = {
  rackUnits: null,
  templates: [],
  devices: [],
  connections: [],
  selectedTemplateKey: null,
  selectedDeviceId: null,
  selectedPort: null,
  pendingPort: null
};

const palette = {
  switch: "#2262f8",
  router: "#8a3ffc",
  firewall: "#d9366e",
  server: "#0a9396",
  storage: "#c7822f",
  patch: "#586174",
  pdu: "#5f7a2d",
  wireless: "#2f9e44",
  custom: "#4f4f4f"
};

const dom = {
  startScreen: document.getElementById("startScreen"),
  workspace: document.getElementById("workspace"),
  rackUnitsInput: document.getElementById("rackUnitsInput"),
  createRackBtn: document.getElementById("createRackBtn"),
  importStartBtn: document.getElementById("importStartBtn"),
  importWorkspaceBtn: document.getElementById("importWorkspaceBtn"),
  exportBtn: document.getElementById("exportBtn"),
  resetBtn: document.getElementById("resetBtn"),
  jsonFileInput: document.getElementById("jsonFileInput"),
  rackTitle: document.getElementById("rackTitle"),
  statusText: document.getElementById("statusText"),
  catalogList: document.getElementById("catalogList"),
  rackGrid: document.getElementById("rackGrid"),
  cableLayer: document.getElementById("cableLayer"),
  deviceList: document.getElementById("deviceList"),
  customDeviceForm: document.getElementById("customDeviceForm"),
  customName: document.getElementById("customName"),
  customHeight: document.getElementById("customHeight"),
  customPorts: document.getElementById("customPorts"),
  selectedDeviceInfo: document.getElementById("selectedDeviceInfo"),
  portForm: document.getElementById("portForm"),
  portFallback: document.getElementById("portFallback"),
  portFrom: document.getElementById("portFrom"),
  portTo: document.getElementById("portTo"),
  portLabel: document.getElementById("portLabel"),
  portVlan: document.getElementById("portVlan"),
  portIp: document.getElementById("portIp"),
  portNotes: document.getElementById("portNotes"),
  connectionList: document.getElementById("connectionList")
};

function init() {
  state.templates = createDefaultTemplates();
  bindEvents();
  renderCatalog();
}

function createDefaultTemplates() {
  return [
    buildTemplate("switch-24", "Switch 24 ports", "switch", 1, 24, "SW"),
    buildTemplate("switch-48", "Switch 48 ports", "switch", 1, 48, "SW"),
    buildTemplate("router", "Routeur", "router", 1, 8, "GE"),
    buildTemplate("firewall", "Pare-feu", "firewall", 1, 8, "FW"),
    buildTemplate("server-1u", "Serveur 1U", "server", 1, 4, "NIC"),
    buildTemplate("server-2u", "Serveur 2U", "server", 2, 6, "NIC"),
    buildTemplate("nas", "NAS", "storage", 2, 4, "LAN"),
    buildTemplate("patch-panel", "Patch Panel", "patch", 1, 24, "PP"),
    buildTemplate("pdu", "PDU", "pdu", 1, 12, "PWR"),
    buildTemplate("wifi-controller", "Contrôleur Wi-Fi", "wireless", 1, 6, "WL")
  ];
}

function buildTemplate(key, name, type, uHeight, portCount, prefix) {
  return {
    key,
    name,
    type,
    uHeight,
    portCount,
    prefix,
    color: palette[type] || palette.custom
  };
}

function bindEvents() {
  dom.createRackBtn.addEventListener("click", () => {
    const units = Number(dom.rackUnitsInput.value);
    if (!Number.isInteger(units) || units < 4 || units > 60) {
      setStatus("Choisissez un nombre de U entre 4 et 60.");
      return;
    }
    initializeRack(units);
  });

  dom.importStartBtn.addEventListener("click", () => openImportPicker());
  dom.importWorkspaceBtn.addEventListener("click", () => openImportPicker());

  dom.exportBtn.addEventListener("click", () => exportJson());
  dom.resetBtn.addEventListener("click", () => resetAll());
  dom.jsonFileInput.addEventListener("change", handleImportFile);

  dom.customDeviceForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = dom.customName.value.trim();
    const uHeight = Number(dom.customHeight.value);
    const portCount = Number(dom.customPorts.value);
    if (!name || !Number.isInteger(uHeight) || uHeight < 1 || uHeight > 8 || !Number.isInteger(portCount) || portCount < 0 || portCount > 96) {
      setStatus("Équipement personnalisé invalide.");
      return;
    }
    const key = "custom-" + slugify(name) + "-" + randomId(4);
    state.templates.push(buildTemplate(key, name, "custom", uHeight, portCount, "P"));
    dom.customName.value = "";
    dom.customHeight.value = "1";
    dom.customPorts.value = "4";
    renderCatalog();
    setStatus("Équipement personnalisé ajouté au catalogue.");
  });

  dom.rackGrid.addEventListener("click", event => {
    const slot = event.target.closest(".rack-slot");
    const deviceNode = event.target.closest(".rack-device");
    const portButton = event.target.closest(".port-btn");

    if (portButton) {
      event.stopPropagation();
      const ref = {
        deviceId: portButton.dataset.deviceId,
        portId: portButton.dataset.portId
      };
      handlePortClick(ref);
      return;
    }

    if (deviceNode) {
      state.selectedDeviceId = deviceNode.dataset.deviceId;
      renderSelectedDevice();
      renderDeviceList();
      renderRack();
      return;
    }

    if (slot) {
      const u = Number(slot.dataset.u);
      placeSelectedTemplateAt(u);
    }
  });

  dom.deviceList.addEventListener("click", event => {
    const removeBtn = event.target.closest("[data-action='remove-device']");
    const selectBtn = event.target.closest("[data-action='select-device']");
    const moveUpBtn = event.target.closest("[data-action='move-up']");
    const moveDownBtn = event.target.closest("[data-action='move-down']");

    if (removeBtn) {
      removeDevice(removeBtn.dataset.deviceId);
      return;
    }
    if (selectBtn) {
      state.selectedDeviceId = selectBtn.dataset.deviceId;
      renderSelectedDevice();
      renderDeviceList();
      renderRack();
      return;
    }
    if (moveUpBtn) {
      moveDevice(moveUpBtn.dataset.deviceId, 1);
      return;
    }
    if (moveDownBtn) {
      moveDevice(moveDownBtn.dataset.deviceId, -1);
    }
  });

  dom.connectionList.addEventListener("click", event => {
    const removeBtn = event.target.closest("[data-action='remove-connection']");
    if (removeBtn) {
      removeConnection(removeBtn.dataset.connectionId);
    }
  });

  [dom.portFrom, dom.portTo, dom.portLabel, dom.portVlan, dom.portIp, dom.portNotes].forEach(input => {
    input.addEventListener("input", () => savePortForm());
  });

  window.addEventListener("resize", () => drawConnections());
}

function initializeRack(units) {
  state.rackUnits = units;
  state.devices = [];
  state.connections = [];
  state.selectedTemplateKey = null;
  state.selectedDeviceId = null;
  state.selectedPort = null;
  state.pendingPort = null;

  dom.startScreen.classList.add("hidden");
  dom.workspace.classList.remove("hidden");
  dom.rackTitle.textContent = "Baie " + units + "U";
  renderCatalog();
  renderRack();
  renderDeviceList();
  renderSelectedDevice();
  renderConnectionList();
  renderPortForm();
  setStatus("Cliquez un équipement du catalogue puis cliquez un U libre.");
}

function renderCatalog() {
  dom.catalogList.innerHTML = state.templates.map(template => {
    const activeClass = template.key === state.selectedTemplateKey ? "active" : "";
    return `
      <article class="catalog-item ${activeClass}">
        <strong>${escapeHtml(template.name)}</strong>
        <span class="chip">${template.uHeight}U • ${template.portCount} ports</span>
        <button class="btn btn-secondary" data-action="choose-template" data-template-key="${template.key}">${template.key === state.selectedTemplateKey ? "Sélectionné" : "Sélectionner"}</button>
      </article>
    `;
  }).join("");

  dom.catalogList.querySelectorAll("[data-action='choose-template']").forEach(button => {
    button.addEventListener("click", () => {
      state.selectedTemplateKey = button.dataset.templateKey;
      renderCatalog();
      const tpl = getSelectedTemplate();
      setStatus(tpl ? `Placement: ${tpl.name} (${tpl.uHeight}U)` : "Sélection vide");
    });
  });
}

function renderRack() {
  if (!state.rackUnits) {
    dom.rackGrid.innerHTML = "";
    return;
  }

  dom.rackGrid.style.setProperty("--rack-units", String(state.rackUnits));
  const slots = [];
  for (let u = state.rackUnits; u >= 1; u -= 1) {
    const occupied = isUnitOccupied(u);
    slots.push(`
      <button class="rack-slot" data-u="${u}" type="button">
        <span>U${u}</span>
        <span>${occupied ? "occupé" : "libre"}</span>
      </button>
    `);
  }

  const devices = state.devices.map(device => {
    const rowStart = rowStartForU(device.topU);
    const activeClass = device.id === state.selectedDeviceId ? "active" : "";
    const portsHtml = device.ports.map(port => {
      const isPending = isSamePort(state.pendingPort, { deviceId: device.id, portId: port.id }) ? "pending" : "";
      const isSelected = isSamePort(state.selectedPort, { deviceId: device.id, portId: port.id }) ? "selected" : "";
      return `<button class="port-btn ${isPending} ${isSelected}" type="button" data-device-id="${device.id}" data-port-id="${port.id}">${escapeHtml(port.name)}</button>`;
    }).join("");

    return `
      <article class="rack-device ${activeClass}" data-device-id="${device.id}" style="grid-row: ${rowStart} / span ${device.uHeight}; background:${device.color};">
        <div class="device-header">
          <strong>${escapeHtml(device.name)}</strong>
          <span>${device.uHeight}U</span>
        </div>
        <div class="device-ports">${portsHtml}</div>
      </article>
    `;
  }).join("");

  dom.rackGrid.innerHTML = slots.join("") + devices;
  drawConnections();
}

function rowStartForU(topU) {
  return state.rackUnits - topU + 1;
}

function isUnitOccupied(u, ignoreDeviceId = null) {
  return state.devices.some(device => {
    if (ignoreDeviceId && device.id === ignoreDeviceId) {
      return false;
    }
    const minU = device.topU - device.uHeight + 1;
    return u <= device.topU && u >= minU;
  });
}

function placeSelectedTemplateAt(topU) {
  if (!state.rackUnits) {
    return;
  }
  const template = getSelectedTemplate();
  if (!template) {
    setStatus("Sélectionnez d'abord un équipement dans le catalogue.");
    return;
  }
  if (!canPlace(topU, template.uHeight)) {
    setStatus("Impossible de placer cet équipement à cette position.");
    return;
  }

  const deviceId = randomId(8);
  const ports = [];
  for (let i = 1; i <= template.portCount; i += 1) {
    ports.push({
      id: "p-" + i,
      name: `${template.prefix}${i}`,
      from: "",
      to: "",
      label: "",
      vlan: "",
      ip: "",
      notes: ""
    });
  }

  state.devices.push({
    id: deviceId,
    templateKey: template.key,
    name: template.name,
    type: template.type,
    color: template.color,
    uHeight: template.uHeight,
    topU,
    ports
  });
  state.selectedDeviceId = deviceId;
  renderRack();
  renderDeviceList();
  renderSelectedDevice();
  setStatus(`${template.name} placé en U${topU}.`);
}

function canPlace(topU, uHeight, ignoreDeviceId = null) {
  const bottomU = topU - uHeight + 1;
  if (bottomU < 1 || topU > state.rackUnits) {
    return false;
  }
  for (let u = topU; u >= bottomU; u -= 1) {
    if (isUnitOccupied(u, ignoreDeviceId)) {
      return false;
    }
  }
  return true;
}

function renderDeviceList() {
  if (state.devices.length === 0) {
    dom.deviceList.innerHTML = `<div class="info-block">Aucun équipement placé.</div>`;
    return;
  }
  const items = [...state.devices].sort((a, b) => b.topU - a.topU).map(device => {
    return `
      <article class="device-row">
        <div class="device-row-head">
          <strong>${escapeHtml(device.name)}</strong>
          <span class="chip">U${device.topU}-${device.topU - device.uHeight + 1}</span>
        </div>
        <div>
          <button class="btn btn-secondary" data-action="select-device" data-device-id="${device.id}">Sélectionner</button>
          <button class="btn btn-secondary" data-action="move-up" data-device-id="${device.id}">Monter</button>
          <button class="btn btn-secondary" data-action="move-down" data-device-id="${device.id}">Descendre</button>
          <button class="btn btn-danger" data-action="remove-device" data-device-id="${device.id}">Supprimer</button>
        </div>
      </article>
    `;
  }).join("");
  dom.deviceList.innerHTML = items;
}

function moveDevice(deviceId, direction) {
  const device = state.devices.find(item => item.id === deviceId);
  if (!device) {
    return;
  }
  const nextTopU = device.topU + direction;
  if (!canPlace(nextTopU, device.uHeight, device.id)) {
    setStatus("Déplacement impossible.");
    return;
  }
  device.topU = nextTopU;
  renderRack();
  renderDeviceList();
  renderSelectedDevice();
}

function removeDevice(deviceId) {
  const device = state.devices.find(item => item.id === deviceId);
  if (!device) {
    return;
  }
  state.devices = state.devices.filter(item => item.id !== deviceId);
  state.connections = state.connections.filter(connection => connection.from.deviceId !== deviceId && connection.to.deviceId !== deviceId);
  if (state.selectedDeviceId === deviceId) {
    state.selectedDeviceId = null;
  }
  if (state.selectedPort && state.selectedPort.deviceId === deviceId) {
    state.selectedPort = null;
  }
  if (state.pendingPort && state.pendingPort.deviceId === deviceId) {
    state.pendingPort = null;
  }
  renderRack();
  renderDeviceList();
  renderConnectionList();
  renderSelectedDevice();
  renderPortForm();
  setStatus(`${device.name} supprimé.`);
}

function renderSelectedDevice() {
  const device = state.devices.find(item => item.id === state.selectedDeviceId);
  if (!device) {
    dom.selectedDeviceInfo.innerHTML = "Aucun équipement sélectionné.";
    return;
  }
  const usedPorts = countConnectedPorts(device.id);
  dom.selectedDeviceInfo.innerHTML = `
    <strong>${escapeHtml(device.name)}</strong><br>
    Type: ${escapeHtml(device.type)}<br>
    Position: U${device.topU} à U${device.topU - device.uHeight + 1}<br>
    Ports: ${device.ports.length} (${usedPorts} connectés)
  `;
}

function countConnectedPorts(deviceId) {
  const connected = new Set();
  state.connections.forEach(connection => {
    if (connection.from.deviceId === deviceId) {
      connected.add(connection.from.portId);
    }
    if (connection.to.deviceId === deviceId) {
      connected.add(connection.to.portId);
    }
  });
  return connected.size;
}

function handlePortClick(ref) {
  state.selectedPort = ref;
  if (state.pendingPort && !isSamePort(state.pendingPort, ref)) {
    createConnection(state.pendingPort, ref);
    state.pendingPort = null;
    setStatus("Câble créé.");
  } else {
    state.pendingPort = ref;
    setStatus("Port sélectionné. Cliquez un second port pour relier un câble.");
  }
  renderRack();
  renderPortForm();
  renderConnectionList();
}

function createConnection(firstRef, secondRef) {
  if (!isValidPortRef(firstRef) || !isValidPortRef(secondRef)) {
    return;
  }
  const duplicate = state.connections.some(connection => {
    const sameA = isSamePort(connection.from, firstRef) && isSamePort(connection.to, secondRef);
    const sameB = isSamePort(connection.from, secondRef) && isSamePort(connection.to, firstRef);
    return sameA || sameB;
  });
  if (duplicate) {
    return;
  }

  const portA = getPort(firstRef);
  const portB = getPort(secondRef);
  const deviceA = getDevice(firstRef.deviceId);
  const deviceB = getDevice(secondRef.deviceId);
  if (!portA || !portB || !deviceA || !deviceB) {
    return;
  }

  if (!portA.to) {
    portA.to = `${deviceB.name} / ${portB.name}`;
  }
  if (!portB.from) {
    portB.from = `${deviceA.name} / ${portA.name}`;
  }

  state.connections.push({
    id: randomId(9),
    from: firstRef,
    to: secondRef,
    cableType: "RJ45",
    label: ""
  });
}

function removeConnection(connectionId) {
  state.connections = state.connections.filter(connection => connection.id !== connectionId);
  renderRack();
  renderConnectionList();
  setStatus("Connexion supprimée.");
}

function renderPortForm() {
  const port = getPort(state.selectedPort);
  if (!port) {
    dom.portForm.classList.add("hidden");
    dom.portFallback.classList.remove("hidden");
    return;
  }
  dom.portForm.classList.remove("hidden");
  dom.portFallback.classList.add("hidden");

  dom.portFrom.value = port.from || "";
  dom.portTo.value = port.to || "";
  dom.portLabel.value = port.label || "";
  dom.portVlan.value = port.vlan || "";
  dom.portIp.value = port.ip || "";
  dom.portNotes.value = port.notes || "";
}

function savePortForm() {
  const port = getPort(state.selectedPort);
  if (!port) {
    return;
  }
  port.from = dom.portFrom.value;
  port.to = dom.portTo.value;
  port.label = dom.portLabel.value;
  port.vlan = dom.portVlan.value;
  port.ip = dom.portIp.value;
  port.notes = dom.portNotes.value;
  renderConnectionList();
}

function renderConnectionList() {
  if (state.connections.length === 0) {
    dom.connectionList.innerHTML = `<div class="info-block">Aucun câble.</div>`;
    drawConnections();
    return;
  }
  dom.connectionList.innerHTML = state.connections.map(connection => {
    const source = describePort(connection.from);
    const target = describePort(connection.to);
    return `
      <article class="connection-row">
        <div class="connection-row-head">
          <strong>${escapeHtml(source)}</strong>
          <span>→</span>
          <strong>${escapeHtml(target)}</strong>
        </div>
        <div>
          <span class="chip">${escapeHtml(connection.cableType)}</span>
          <button class="btn btn-danger" data-action="remove-connection" data-connection-id="${connection.id}">Supprimer</button>
        </div>
      </article>
    `;
  }).join("");
  drawConnections();
}

function drawConnections() {
  const rect = dom.rackGrid.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  dom.cableLayer.setAttribute("width", String(width));
  dom.cableLayer.setAttribute("height", String(height));
  dom.cableLayer.setAttribute("viewBox", `0 0 ${width} ${height}`);
  dom.cableLayer.innerHTML = "";

  state.connections.forEach((connection, index) => {
    const a = findPortCenter(connection.from);
    const b = findPortCenter(connection.to);
    if (!a || !b) {
      return;
    }
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const offset = Math.max(40, Math.abs(b.x - a.x) * 0.35);
    const color = index % 2 === 0 ? "#1db954" : "#6fdcff";
    path.setAttribute("d", `M ${a.x} ${a.y} C ${a.x + offset} ${a.y}, ${b.x - offset} ${b.y}, ${b.x} ${b.y}`);
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", "2.5");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke-linecap", "round");
    dom.cableLayer.appendChild(path);
  });
}

function findPortCenter(ref) {
  if (!ref) {
    return null;
  }
  const selector = `.port-btn[data-device-id="${ref.deviceId}"][data-port-id="${ref.portId}"]`;
  const node = dom.rackGrid.querySelector(selector);
  if (!node) {
    return null;
  }
  const rackRect = dom.rackGrid.getBoundingClientRect();
  const portRect = node.getBoundingClientRect();
  return {
    x: portRect.left - rackRect.left + portRect.width / 2,
    y: portRect.top - rackRect.top + portRect.height / 2
  };
}

function describePort(ref) {
  const port = getPort(ref);
  const device = getDevice(ref?.deviceId);
  if (!port || !device) {
    return "Port inconnu";
  }
  return `${device.name} / ${port.name}`;
}

function getSelectedTemplate() {
  return state.templates.find(template => template.key === state.selectedTemplateKey) || null;
}

function getDevice(deviceId) {
  return state.devices.find(item => item.id === deviceId) || null;
}

function getPort(ref) {
  if (!ref || !ref.deviceId || !ref.portId) {
    return null;
  }
  const device = getDevice(ref.deviceId);
  if (!device) {
    return null;
  }
  return device.ports.find(port => port.id === ref.portId) || null;
}

function isValidPortRef(ref) {
  return Boolean(getPort(ref));
}

function isSamePort(a, b) {
  return Boolean(a && b && a.deviceId === b.deviceId && a.portId === b.portId);
}

function openImportPicker() {
  dom.jsonFileInput.value = "";
  dom.jsonFileInput.click();
}

function handleImportFile(event) {
  const file = event.target.files?.[0];
  if (!file) {
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const raw = JSON.parse(String(reader.result || "{}"));
      importState(raw);
      setStatus("JSON importé.");
    } catch {
      setStatus("Fichier JSON invalide.");
    }
  };
  reader.readAsText(file);
}

function importState(raw) {
  const units = Number(raw?.rackUnits);
  if (!Number.isInteger(units) || units < 4 || units > 60) {
    throw new Error("rackUnits invalid");
  }

  const templatesByKey = new Map(state.templates.map(template => [template.key, template]));
  const devices = Array.isArray(raw.devices) ? raw.devices : [];
  const normalizedDevices = devices.map(device => normalizeDevice(device, templatesByKey, units)).filter(Boolean);

  const connections = Array.isArray(raw.connections) ? raw.connections : [];
  const normalizedConnections = connections.map(connection => normalizeConnection(connection, normalizedDevices)).filter(Boolean);

  state.rackUnits = units;
  state.devices = normalizedDevices;
  state.connections = normalizedConnections;
  state.selectedTemplateKey = null;
  state.selectedDeviceId = normalizedDevices[0]?.id || null;
  state.selectedPort = null;
  state.pendingPort = null;

  dom.startScreen.classList.add("hidden");
  dom.workspace.classList.remove("hidden");
  dom.rackTitle.textContent = "Baie " + units + "U";
  renderCatalog();
  renderRack();
  renderDeviceList();
  renderSelectedDevice();
  renderConnectionList();
  renderPortForm();
}

function normalizeDevice(device, templatesByKey, units) {
  if (!device || typeof device !== "object") {
    return null;
  }
  const uHeight = Number(device.uHeight);
  const topU = Number(device.topU);
  if (!Number.isInteger(uHeight) || !Number.isInteger(topU) || uHeight < 1 || topU < 1 || topU > units) {
    return null;
  }
  const bottomU = topU - uHeight + 1;
  if (bottomU < 1) {
    return null;
  }

  const id = String(device.id || randomId(8));
  const template = templatesByKey.get(String(device.templateKey || "")) || null;
  const name = String(device.name || template?.name || "Équipement");
  const type = String(device.type || template?.type || "custom");
  const color = String(device.color || template?.color || palette[type] || palette.custom);
  const portsRaw = Array.isArray(device.ports) ? device.ports : [];
  const ports = portsRaw.map((port, index) => ({
    id: String(port?.id || "p-" + (index + 1)),
    name: String(port?.name || "P" + (index + 1)),
    from: String(port?.from || ""),
    to: String(port?.to || ""),
    label: String(port?.label || ""),
    vlan: String(port?.vlan || ""),
    ip: String(port?.ip || ""),
    notes: String(port?.notes || "")
  }));

  return {
    id,
    templateKey: String(device.templateKey || ""),
    name,
    type,
    color,
    uHeight,
    topU,
    ports
  };
}

function normalizeConnection(connection, devices) {
  if (!connection || typeof connection !== "object") {
    return null;
  }
  const from = normalizePortRef(connection.from, devices);
  const to = normalizePortRef(connection.to, devices);
  if (!from || !to) {
    return null;
  }
  return {
    id: String(connection.id || randomId(9)),
    from,
    to,
    cableType: String(connection.cableType || "RJ45"),
    label: String(connection.label || "")
  };
}

function normalizePortRef(ref, devices) {
  if (!ref || typeof ref !== "object") {
    return null;
  }
  const deviceId = String(ref.deviceId || "");
  const portId = String(ref.portId || "");
  const device = devices.find(item => item.id === deviceId);
  if (!device) {
    return null;
  }
  const portExists = device.ports.some(port => port.id === portId);
  if (!portExists) {
    return null;
  }
  return { deviceId, portId };
}

function exportJson() {
  if (!state.rackUnits) {
    setStatus("Aucune baie à exporter.");
    return;
  }
  const payload = {
    schema: "baymaker.v1",
    rackUnits: state.rackUnits,
    devices: state.devices,
    connections: state.connections
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `baymaker-${state.rackUnits}u.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setStatus("Export JSON généré.");
}

function resetAll() {
  state.rackUnits = null;
  state.devices = [];
  state.connections = [];
  state.selectedTemplateKey = null;
  state.selectedDeviceId = null;
  state.selectedPort = null;
  state.pendingPort = null;
  dom.startScreen.classList.remove("hidden");
  dom.workspace.classList.add("hidden");
  dom.rackGrid.innerHTML = "";
  dom.connectionList.innerHTML = "";
  renderCatalog();
}

function setStatus(text) {
  dom.statusText.textContent = text;
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function randomId(length = 8) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let output = "";
  for (let i = 0; i < length; i += 1) {
    output += chars[Math.floor(Math.random() * chars.length)];
  }
  return output;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

init();
