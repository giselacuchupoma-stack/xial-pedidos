"use strict";

const porId = (id) => document.getElementById(id);
const tipos = { urgente: "Urgente", agencia: "Para agencia", programado: "Programado" };
const envios = {
  agencia: { nombre: "Agencia", campo: "Nombre de la agencia", requerido: true },
  lugar: { nombre: "Envío a lugar determinado", campo: "Dirección o lugar de entrega", requerido: true },
  tienda: { nombre: "Tienda", campo: "Tienda o punto de recojo (opcional)", requerido: false },
  almacen: { nombre: "Recojo en almacén", campo: "Almacén de recojo (por ejemplo, Rímac o Inmaculada)", requerido: true },
  otros: { nombre: "Otros", campo: "Especifica el tipo de envío", requerido: true },
};
const estados = {
  recibido: "Recibido",
  preparacion: "En preparación",
  listo: "Listo para despacho",
  despachado: "Despachado",
  entregado: "Entregado",
  cancelado: "Cancelado",
};
const formatos = {
  jpg: ["image/jpeg", [255, 216, 255]],
  jpeg: ["image/jpeg", [255, 216, 255]],
  png: ["image/png", [137, 80, 78, 71, 13, 10, 26, 10]],
  webp: ["image/webp", [82, 73, 70, 70]],
  pdf: ["application/pdf", [37, 80, 68, 70, 45]],
};
const limiteArchivo = 10 * 1024 * 1024;
const fechaLima = new Intl.DateTimeFormat("es-PE", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Lima",
});
let base;
let pedidos = [];
let pedidoActivo = null;
let versionEscaneo = 0;
const valoresDeGuia = new Map();
const vistasAdjuntos = new Map();

function abrirBase() {
  return new Promise((resolve, reject) => {
    const peticion = indexedDB.open("xial-pedidos-demo-academica", 1);
    peticion.onupgradeneeded = () => peticion.result.createObjectStore("pedidos", { keyPath: "id" });
    peticion.onsuccess = () => resolve(peticion.result);
    peticion.onerror = () => reject(peticion.error);
  });
}

function leerPedidos() {
  return new Promise((resolve, reject) => {
    const lectura = base.transaction("pedidos").objectStore("pedidos").getAll();
    lectura.onsuccess = () => resolve(lectura.result);
    lectura.onerror = () => reject(lectura.error);
  });
}

function guardarEnBase(crearOperacion) {
  return new Promise((resolve, reject) => {
    const transaccion = base.transaction("pedidos", "readwrite");
    transaccion.oncomplete = () => resolve();
    transaccion.onerror = (evento) => reject(evento.target.error ?? transaccion.error);
    transaccion.onabort = () => reject(transaccion.error);
    crearOperacion(transaccion.objectStore("pedidos"));
  });
}

async function cargarEjemplos() {
  const boton = porId("cargar-ejemplos");
  boton.disabled = true;
  mostrarError("pedidos-error");
  const ahora = Date.now();
  const horas = (cantidad) => new Date(ahora + cantidad * 3_600_000).toISOString();
  const creado = horas(-4);
  const ejemplos = [
    { referencia: "DEMO-XIAL-01", cliente: "Cliente ficticio A", tipo: "urgente",
      envio: "tienda", destino: "Tienda de demostración", estado: "preparacion", compromiso: horas(-1) },
    { referencia: "DEMO-XIAL-02", cliente: "Cliente ficticio B", tipo: "agencia",
      envio: "agencia", destino: "Agencia ficticia", estado: "listo", compromiso: horas(6) },
    { referencia: "DEMO-XIAL-03", cliente: "Cliente ficticio C", tipo: "programado",
      envio: "almacen", destino: "Almacén de demostración", estado: "recibido", compromiso: horas(24) },
  ];
  let insertados = 0;
  try {
    await guardarEnBase((almacen) => {
      for (const ejemplo of ejemplos) {
        const lectura = almacen.get(ejemplo.referencia);
        lectura.onsuccess = () => {
          if (lectura.result) return;
          almacen.add({
            ...ejemplo,
            id: ejemplo.referencia,
            creado,
            notas: "Pedido ficticio para la demostración académica.",
            documento: "",
            llegada: "",
            adjuntos: [],
            historial: [{ estado: ejemplo.estado, fecha: creado, nota: "Ejemplo académico." }],
          });
          insertados += 1;
        };
      }
    });
    pedidos = await leerPedidos();
    renderizarLista();
    renderizarDashboard();
    porId("pedidos-aviso").textContent = insertados ? "Se cargaron los pedidos ficticios disponibles." : "Los pedidos ficticios ya están cargados.";
  } catch {
    mostrarError("pedidos-error", "No se pudieron cargar los pedidos ficticios en este navegador.");
  } finally {
    boton.disabled = false;
  }
}

function normalizar(texto) {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}

function mostrarError(id, mensaje = "") {
  const aviso = porId(id);
  aviso.textContent = mensaje;
  aviso.hidden = !mensaje;
}

function fechaVisible(fecha) {
  return fecha ? fechaLima.format(new Date(fecha)) : "Sin fecha";
}

function terminado(pedido) {
  return pedido.estado === "entregado" || pedido.estado === "cancelado";
}

function vencido(pedido) {
  return !terminado(pedido) && pedido.compromiso && Date.parse(pedido.compromiso) < Date.now();
}

function nodo(tag, texto) {
  const elemento = document.createElement(tag);
  elemento.textContent = texto;
  return elemento;
}

function datosEnvio(pedido) {
  const tipo = pedido.envio ?? (pedido.agencia ? "agencia" : "");
  return { tipo, nombre: envios[tipo]?.nombre ?? "Sin especificar", destino: pedido.destino ?? pedido.agencia ?? "" };
}

function mostrarVista(id, titulo) {
  if (id !== "pedido-detalle-vista") limpiarVistasAdjuntos();
  for (const vista of ["dashboard-pedidos", "lista-pedidos", "pedido-nuevo-vista", "pedido-detalle-vista"]) {
    porId(vista).hidden = vista !== id;
  }
  for (const [boton, activo] of [
    ["ver-dashboard-pedidos", id === "dashboard-pedidos"],
    ["nuevo-pedido", id === "pedido-nuevo-vista"],
    ["ver-estado-pedidos", id === "lista-pedidos" || id === "pedido-detalle-vista"],
  ]) {
    const pestana = porId(boton);
    pestana.className = activo ? "primary" : "secondary";
    if (activo) pestana.setAttribute("aria-current", "page");
    else pestana.removeAttribute("aria-current");
  }
  if (titulo) porId(titulo).focus();
}

function prioridadOperativa(a, b) {
  return Number(terminado(a)) - Number(terminado(b)) ||
    Number(b.tipo === "urgente") - Number(a.tipo === "urgente") ||
    Number(Boolean(vencido(b))) - Number(Boolean(vencido(a))) ||
    Number(datosEnvio(b).tipo === "tienda") - Number(datosEnvio(a).tipo === "tienda") ||
    (a.compromiso || "9999").localeCompare(b.compromiso || "9999") ||
    b.creado.localeCompare(a.creado);
}

function abrirDetalle(pedido) {
  renderizarDetalle(pedido);
  mostrarVista("pedido-detalle-vista", "pedido-detalle-titulo");
}

function renderizarDashboard() {
  const grupos = porId("dashboard-grupos");
  grupos.replaceChildren();
  for (const [envio, titulo] of [["tienda", "Pedidos de tienda"], ["agencia", "Pedidos de agencia"]]) {
    const grupo = pedidos.filter((pedido) => datosEnvio(pedido).tipo === envio);
    const pendientes = grupo.filter((pedido) => !terminado(pedido)).sort(prioridadOperativa);
    const tarjeta = document.createElement("section");
    tarjeta.className = "panel";
    const cabecera = document.createElement("div");
    cabecera.className = "orders-header";
    const ver = nodo("button", "Ver todos");
    ver.type = "button";
    ver.className = "secondary";
    ver.setAttribute("aria-label", `Ver todos los ${titulo.toLowerCase()}`);
    ver.addEventListener("click", () => {
      porId("pedido-buscar").value = "";
      porId("pedido-filtro-tipo").value = "";
      porId("pedido-filtro-estado").value = "";
      porId("pedido-filtro-envio").value = envio;
      renderizarLista();
      mostrarVista("lista-pedidos", "lista-titulo");
    });
    cabecera.append(nodo("h2", titulo), ver);

    const indicadores = document.createElement("dl");
    indicadores.className = "order-dashboard-metrics";
    for (const [texto, cantidad] of [
      ["Abiertos", pendientes.length],
      ["Urgentes", pendientes.filter((pedido) => pedido.tipo === "urgente").length],
      ["Vencidos", pendientes.filter(vencido).length],
    ]) {
      const indicador = document.createElement("div");
      if (texto !== "Abiertos" && cantidad > 0) indicador.className = "order-dashboard-warning";
      indicador.append(nodo("dt", texto), nodo("dd", cantidad));
      indicadores.append(indicador);
    }
    tarjeta.append(cabecera, indicadores);
    if (pendientes.length) {
      const lista = document.createElement("ul");
      lista.className = "order-dashboard-list";
      for (const pedido of pendientes.slice(0, 5)) {
        const item = document.createElement("li");
        const abrir = nodo("button", `${pedido.referencia} · ${pedido.cliente}`);
        abrir.type = "button";
        abrir.className = "secondary";
        abrir.addEventListener("click", () => abrirDetalle(pedido));
        const estado = nodo("small", estados[pedido.estado]);
        for (const [activo, texto] of [[pedido.tipo === "urgente", "Urgente"], [vencido(pedido), "Vencido"]]) {
          if (!activo) continue;
          const aviso = nodo("span", texto);
          aviso.className = "stock-alerta";
          estado.append(aviso);
        }
        item.append(abrir, estado);
        lista.append(item);
      }
      tarjeta.append(lista);
    } else {
      tarjeta.append(nodo("p", "No hay pedidos abiertos."));
    }
    grupos.append(tarjeta);
  }
}

function renderizarLista() {
  const consulta = normalizar(porId("pedido-buscar").value);
  const tipo = porId("pedido-filtro-tipo").value;
  const estado = porId("pedido-filtro-estado").value;
  const envio = porId("pedido-filtro-envio").value;
  const visibles = pedidos.filter((pedido) =>
    (!tipo || tipo === pedido.tipo) && (!estado || estado === pedido.estado) &&
    (!envio || envio === datosEnvio(pedido).tipo) &&
    normalizar(`${pedido.referencia} ${pedido.cliente} ${datosEnvio(pedido).destino} ${pedido.llegada ?? ""}`).includes(consulta));
  visibles.sort(prioridadOperativa);

  const filas = porId("pedido-filas");
  filas.replaceChildren();
  porId("pedido-tabla").hidden = visibles.length === 0;
  porId("pedido-resultado").textContent = visibles.length
    ? `${visibles.length} de ${pedidos.length} pedidos`
    : pedidos.length ? "No hay pedidos que coincidan con los filtros." : "Todavía no hay pedidos registrados.";
  for (const pedido of visibles) {
    const fila = document.createElement("tr");
    const referencia = nodo("th", pedido.referencia);
    referencia.scope = "row";
    const tipoCelda = document.createElement("td");
    const tipoEtiqueta = nodo("span", tipos[pedido.tipo]);
    tipoEtiqueta.className = pedido.tipo === "urgente" ? "order-label order-urgent" : "order-label";
    tipoCelda.append(tipoEtiqueta);
    const envio = datosEnvio(pedido);
    const envioCelda = nodo("td", envio.nombre);
    if (envio.destino) envioCelda.append(nodo("small", envio.destino));
    const compromiso = nodo("td", fechaVisible(pedido.compromiso));
    if (vencido(pedido)) {
      const etiqueta = nodo("span", "Vencido");
      etiqueta.className = "stock-alerta";
      compromiso.append(document.createElement("br"), etiqueta);
    }
    const accion = document.createElement("td");
    const boton = nodo("button", "Ver detalle");
    boton.type = "button";
    boton.className = "secondary";
    boton.setAttribute("aria-label", `Ver detalle del pedido ${pedido.referencia}`);
    boton.addEventListener("click", () => abrirDetalle(pedido));
    accion.append(boton);
    fila.append(referencia, nodo("td", pedido.cliente), tipoCelda, envioCelda, compromiso, nodo("td", estados[pedido.estado]), accion);
    filas.append(fila);
  }
}

function descargarAdjunto(adjunto) {
  const url = URL.createObjectURL(adjunto.archivo);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = adjunto.nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function cerrarVistaAdjunto(vista) {
  const url = vistasAdjuntos.get(vista);
  if (!url) return;
  vista.replaceChildren();
  URL.revokeObjectURL(url);
  vistasAdjuntos.delete(vista);
}

function limpiarVistasAdjuntos() {
  for (const vista of vistasAdjuntos.keys()) cerrarVistaAdjunto(vista);
}

async function prepararImpresionPdf(archivo, documento) {
  const carga = globalThis.pdfjsLib.getDocument({
    data: new Uint8Array(await archivo.arrayBuffer()), useSystemFonts: true, useWasm: false,
  });
  try {
    const pdf = await carga.promise;
    for (let numero = 1; numero <= pdf.numPages; numero += 1) {
      const pagina = await pdf.getPage(numero);
      const original = pagina.getViewport({ scale: 1 });
      const escala = Math.min(2, 2600 / Math.max(original.width, original.height));
      const viewport = pagina.getViewport({ scale: escala });
      const hoja = documento.createElement("div");
      const lienzo = documento.createElement("canvas");
      hoja.className = "hoja";
      lienzo.width = Math.ceil(viewport.width);
      lienzo.height = Math.ceil(viewport.height);
      hoja.style.setProperty("--ancho", `${original.width / 72}in`);
      hoja.style.setProperty("--alto", `${original.height / 72}in`);
      hoja.append(lienzo);
      documento.body.append(hoja);
      await pagina.render({ canvas: lienzo, viewport, intent: "print" }).promise;
      pagina.cleanup();
    }
  } finally {
    await carga.destroy();
  }
}

async function imprimirAdjunto(adjunto, aviso, boton) {
  aviso.textContent = "";
  const ventana = window.open("", "_blank");
  if (!ventana) {
    aviso.textContent = "El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes e inténtalo de nuevo.";
    return;
  }
  ventana.opener = null;
  boton.disabled = true;
  const documento = ventana.document;
  documento.title = adjunto.nombre;
  documento.documentElement.lang = "es";
  const estilo = documento.createElement("style");
  estilo.textContent = `
    @page { margin: 10mm; }
    body { margin: 0; font-family: system-ui, sans-serif; }
    .instruccion { margin: 12px; }
    .hoja { break-inside: avoid; break-after: page; display: grid; place-items: start center; }
    .hoja:last-child { break-after: auto; }
    canvas, img { display: block; margin-inline: auto; max-width: 100%; max-height: 250mm; object-fit: contain; }
    canvas { width: var(--ancho); height: auto; aspect-ratio: calc(var(--ancho) / var(--alto)); }
    @media print { .instruccion { display: none; } }
  `;
  documento.head.append(estilo);
  const mensaje = documento.createElement("p");
  mensaje.className = "instruccion";
  mensaje.textContent = "Preparando el archivo para imprimir…";
  documento.body.append(mensaje);
  let urlImagen;
  try {
    if (adjunto.archivo.type === "application/pdf") {
      await prepararImpresionPdf(adjunto.archivo, documento);
    } else {
      const imagen = documento.createElement("img");
      imagen.alt = adjunto.nombre;
      urlImagen = URL.createObjectURL(adjunto.archivo);
      imagen.src = urlImagen;
      documento.body.append(imagen);
      await imagen.decode();
    }
    if (ventana.closed) return;
    const reimprimir = documento.createElement("button");
    reimprimir.type = "button";
    reimprimir.textContent = "Imprimir";
    reimprimir.addEventListener("click", () => ventana.print());
    mensaje.replaceChildren(reimprimir);
    ventana.focus();
    ventana.print();
  } catch {
    aviso.textContent = "No se pudo preparar el adjunto para imprimir. Descárgalo y ábrelo en tu visor.";
    if (!ventana.closed) ventana.close();
  } finally {
    if (urlImagen) URL.revokeObjectURL(urlImagen);
    boton.disabled = false;
  }
}

function crearVistaAdjunto(adjunto) {
  const item = document.createElement("li");
  const desplegable = document.createElement("details");
  desplegable.className = "order-attachment";
  const titulo = nodo("summary", adjunto.nombre);
  const vista = document.createElement("div");
  vista.className = "order-preview";
  const acciones = document.createElement("div");
  acciones.className = "actions";
  const imprimir = nodo("button", "Imprimir");
  const descargar = nodo("button", "Descargar");
  const aviso = nodo("p", "");
  aviso.className = "field-note";
  aviso.setAttribute("role", "status");
  for (const boton of [imprimir, descargar]) {
    boton.type = "button";
    boton.className = "secondary";
    boton.setAttribute("aria-label", `${boton.textContent} ${adjunto.nombre}`);
  }
  imprimir.addEventListener("click", () => imprimirAdjunto(adjunto, aviso, imprimir));
  descargar.addEventListener("click", () => descargarAdjunto(adjunto));
  desplegable.addEventListener("toggle", () => {
    if (!desplegable.open) {
      cerrarVistaAdjunto(vista);
      return;
    }
    if (!desplegable.isConnected || vistasAdjuntos.has(vista)) return;
    const url = URL.createObjectURL(adjunto.archivo);
    vistasAdjuntos.set(vista, url);
    if (adjunto.archivo.type === "application/pdf") {
      const visor = document.createElement("iframe");
      visor.title = `Vista previa de ${adjunto.nombre}`;
      visor.src = url;
      vista.append(visor);
    } else {
      const imagen = document.createElement("img");
      imagen.alt = adjunto.nombre;
      imagen.src = url;
      vista.append(imagen);
    }
  });
  acciones.append(imprimir, descargar);
  desplegable.append(titulo, vista, acciones, aviso);
  item.append(desplegable);
  return item;
}

function renderizarDetalle(pedido) {
  pedidoActivo = pedido.id;
  porId("pedido-detalle-titulo").textContent = `Pedido ${pedido.referencia}`;
  const datos = porId("pedido-datos");
  datos.replaceChildren();
  const envio = datosEnvio(pedido);
  const campos = [
    ["Cliente", pedido.cliente], ["Tipo", tipos[pedido.tipo]], ["Estado", estados[pedido.estado]],
    ["Compromiso", fechaVisible(pedido.compromiso)], ["Registrado", fechaVisible(pedido.creado)],
    ["Tipo de envío", envio.nombre],
  ];
  if (envio.destino) campos.push(["Destino o indicaciones", envio.destino]);
  if (pedido.documento) campos.push(["Documento del destinatario", pedido.documento]);
  if (pedido.llegada && pedido.llegada !== envio.destino) campos.push(["Punto de llegada de la guía", pedido.llegada]);
  if (pedido.notas) campos.push(["Detalle", pedido.notas]);
  for (const [etiqueta, valor] of campos) {
    const campo = document.createElement("div");
    campo.append(nodo("dt", etiqueta), nodo("dd", valor));
    datos.append(campo);
  }
  porId("pedido-actualizar-form").reset();
  porId("pedido-estado").value = pedido.estado;
  mostrarError("pedido-actualizar-error");

  const adjuntos = porId("pedido-adjuntos");
  limpiarVistasAdjuntos();
  adjuntos.replaceChildren();
  if (!pedido.adjuntos.length) adjuntos.append(nodo("li", "Sin archivos adjuntos."));
  for (const adjunto of pedido.adjuntos) {
    adjuntos.append(crearVistaAdjunto(adjunto));
  }

  const historial = porId("pedido-eventos");
  historial.replaceChildren();
  for (const evento of [...pedido.historial].reverse()) {
    const item = document.createElement("li");
    item.append(nodo("strong", estados[evento.estado]), nodo("small", fechaVisible(evento.fecha)));
    if (evento.nota) item.append(nodo("p", evento.nota));
    historial.append(item);
  }
}

async function prepararAdjuntos(archivos) {
  const adjuntos = [];
  for (const archivo of archivos) {
    const extension = archivo.name.split(".").pop().toLowerCase();
    const formato = Object.hasOwn(formatos, extension) ? formatos[extension] : null;
    if (!formato) throw new Error(`Formato no admitido: ${archivo.name}. Usa JPG, PNG, WebP o PDF.`);
    if (!archivo.size || archivo.size > limiteArchivo) {
      throw new Error(`El archivo ${archivo.name} está vacío o supera los 10 MB.`);
    }
    const [mime, firma] = formato;
    const bytes = new Uint8Array(await archivo.slice(0, 12).arrayBuffer());
    const firmaValida = firma.every((byte, indice) => bytes[indice] === byte);
    const webpValido = extension !== "webp" || [87, 69, 66, 80].every((byte, indice) => bytes[8 + indice] === byte);
    if (!firmaValida || !webpValido) {
      throw new Error(`El contenido de ${archivo.name} no coincide con su extensión.`);
    }
    adjuntos.push({ nombre: archivo.name, archivo: archivo.slice(0, archivo.size, mime) });
  }
  return adjuntos;
}

function actualizarCamposTipo() {
  const tipo = porId("pedido-tipo").value;
  porId("pedido-compromiso").required = tipo === "programado";
}

function actualizarCamposEnvio() {
  const envio = envios[porId("pedido-envio").value];
  porId("pedido-destino-campo").hidden = !envio;
  porId("pedido-destino-etiqueta").textContent = envio?.campo ?? "Destino";
  porId("pedido-destino").required = envio?.requerido ?? false;
}

function limpiarDatosDeGuia() {
  for (const [campo, valor] of valoresDeGuia) {
    if (campo.value === valor) campo.value = "";
  }
  valoresDeGuia.clear();
  actualizarCamposEnvio();
}

function completarCampoDeGuia(id, valor) {
  const campo = porId(id);
  if (campo.value.trim() || !valor || (campo.maxLength > 0 && valor.length > campo.maxLength)) return false;
  campo.value = valor;
  valoresDeGuia.set(campo, valor);
  return true;
}

function consolidarValores(guias, leerValor) {
  const valores = new Map();
  for (const guia of guias) {
    for (const valor of [leerValor(guia)].flat().filter(Boolean)) valores.set(normalizar(valor), valor);
  }
  return [...valores.values()];
}

async function escanearAdjuntos() {
  const version = ++versionEscaneo;
  const aviso = porId("pedido-lectura-agencia");
  const boton = porId("pedido-escanear");
  const envio = porId("pedido-envio");
  const archivos = [...porId("pedido-archivos").files];
  const detalleTexto = porId("pedido-texto-lectura");
  boton.disabled = !archivos.length;
  aviso.textContent = "";
  detalleTexto.open = false;
  detalleTexto.hidden = true;
  porId("pedido-texto-extraido").textContent = "";
  if (!archivos.length) return;
  boton.disabled = true;
  aviso.textContent = "Leyendo datos de los archivos adjuntos…";
  const guias = [];
  const textos = [];
  let errorLectura = false;
  for (const archivo of archivos) {
    if (!archivo.size || archivo.size > limiteArchivo) continue;
    const extension = archivo.name.split(".").pop().toLowerCase();
    if (!Object.hasOwn(formatos, extension)) continue;
    try {
      const texto = extension === "pdf" ? await leerTextoPdf(archivo) : await leerTextoImagen(archivo);
      if (texto?.trim()) {
        textos.push(`${archivo.name}\n${texto.trim()}`);
        guias.push(datosDeGuia(texto));
      }
    } catch {
      errorLectura = true;
    }
  }
  if (version !== versionEscaneo) return;
  boton.disabled = false;
  if (textos.length) {
    porId("pedido-texto-extraido").textContent = textos.join("\n\n");
    detalleTexto.hidden = false;
  }
  const referencias = consolidarValores(guias, (guia) => guia.referencia);
  if (referencias.length > 1) {
    aviso.textContent = "Los adjuntos contienen referencias de guías distintas. Adjunta una sola guía para completar el formulario.";
    return;
  }
  const completados = [];
  let conflicto = false;
  for (const [campo, etiqueta, clave] of [
    ["pedido-referencia", "referencia", "referencia"], ["pedido-cliente", "cliente", "cliente"],
    ["pedido-documento", "documento del destinatario", "documento"], ["pedido-llegada", "punto de llegada", "llegada"],
  ]) {
    const valores = consolidarValores(guias, (guia) => guia[clave]);
    if (valores.length > 1) conflicto = true;
    if (valores.length === 1 && completarCampoDeGuia(campo, valores[0])) completados.push(etiqueta);
  }
  const agencias = consolidarValores(guias, (guia) => guia.agencias);
  if ((!envio.value || envio.value === "agencia") && agencias.length === 1) {
    if (completarCampoDeGuia("pedido-envio", "agencia")) actualizarCamposEnvio();
    if (completarCampoDeGuia("pedido-destino", agencias[0])) completados.push("agencia");
  } else if (envio.value === "lugar") {
    const lugares = consolidarValores(guias, (guia) => guia.llegada);
    if (lugares.length === 1 && completarCampoDeGuia("pedido-destino", lugares[0])) completados.push("destino del envío");
  }
  aviso.textContent = completados.length
    ? `Datos completados: ${completados.join(", ")}. Revísalos antes de registrar.`
    : errorLectura ? "No se pudieron leer todos los adjuntos. Prueba con otra captura o con el PDF de la guía."
      : textos.length ? "Se leyó el adjunto, sin encontrar campos nuevos de la guía. Revisa el texto reconocido."
        : "No se pudo reconocer texto. Haz una captura más amplia y nítida de la guía.";
  if (conflicto || agencias.length > 1) aviso.textContent += " Hay datos distintos en los adjuntos. Revisa los campos pendientes.";
}

porId("pedido-pegar-captura").addEventListener("paste", (evento) => {
  const datos = evento.clipboardData;
  const archivos = [...(datos?.files ?? [])];
  if (!archivos.length) {
    for (const item of datos?.items ?? []) {
      if (item.kind !== "file") continue;
      const archivo = item.getAsFile();
      if (archivo) archivos.push(archivo);
    }
  }
  const extensiones = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
  const imagenes = archivos.filter((archivo) => Object.hasOwn(extensiones, archivo.type));
  const aviso = porId("pedido-lectura-agencia");
  if (!imagenes.length) {
    aviso.textContent = "Copia una captura JPG, PNG o WebP y vuelve a pegarla en el recuadro.";
    return;
  }
  evento.preventDefault();
  if (imagenes.some((imagen) => imagen.size > limiteArchivo)) {
    aviso.textContent = "La captura supera los 10 MB por archivo. Recórtala y vuelve a pegarla.";
    return;
  }
  const adjuntos = porId("pedido-archivos");
  const transferencia = new DataTransfer();
  for (const archivo of adjuntos.files) transferencia.items.add(archivo);
  for (const [indice, imagen] of imagenes.entries()) {
    const nombre = `captura-${Date.now()}-${indice + 1}.${extensiones[imagen.type]}`;
    transferencia.items.add(new File([imagen], nombre, { type: imagen.type }));
  }
  adjuntos.files = transferencia.files;
  escanearAdjuntos();
});

for (const [valor, etiqueta] of Object.entries(tipos)) {
  for (const id of ["pedido-tipo", "pedido-filtro-tipo"]) porId(id).add(new Option(etiqueta, valor));
}
for (const [valor, etiqueta] of Object.entries(estados)) {
  for (const id of ["pedido-estado", "pedido-filtro-estado"]) porId(id).add(new Option(etiqueta, valor));
}
for (const [valor, envio] of Object.entries(envios)) {
  porId("pedido-envio").add(new Option(envio.nombre, valor));
  porId("pedido-filtro-envio").add(new Option(envio.nombre, valor));
}

porId("pedido-tipo").addEventListener("change", () => {
  actualizarCamposTipo();
  if (porId("pedido-tipo").value === "agencia" && !porId("pedido-envio").value) {
    porId("pedido-envio").value = "agencia";
    actualizarCamposEnvio();
  }
});
porId("pedido-envio").addEventListener("change", () => {
  valoresDeGuia.delete(porId("pedido-envio"));
  valoresDeGuia.delete(porId("pedido-destino"));
  porId("pedido-destino").value = "";
  actualizarCamposEnvio();
});
for (const id of ["pedido-referencia", "pedido-cliente", "pedido-documento", "pedido-llegada", "pedido-destino"]) {
  const campo = porId(id);
  campo.addEventListener("input", () => valoresDeGuia.delete(campo));
}
porId("pedido-archivos").addEventListener("change", () => {
  limpiarDatosDeGuia();
  escanearAdjuntos();
});
porId("pedido-escanear").addEventListener("click", escanearAdjuntos);
porId("pedido-buscar").addEventListener("input", renderizarLista);
for (const id of ["pedido-filtro-tipo", "pedido-filtro-estado", "pedido-filtro-envio"]) {
  porId(id).addEventListener("change", renderizarLista);
}
porId("ver-dashboard-pedidos").addEventListener("click", () => {
  pedidoActivo = null;
  renderizarDashboard();
  mostrarVista("dashboard-pedidos", "dashboard-titulo");
});
porId("cargar-ejemplos").addEventListener("click", cargarEjemplos);
for (const id of ["ver-estado-pedidos", "pedido-volver-detalle"]) {
  porId(id).addEventListener("click", () => {
    pedidoActivo = null;
    mostrarVista("lista-pedidos", "lista-titulo");
  });
}
porId("nuevo-pedido").addEventListener("click", () => {
  pedidoActivo = null;
  actualizarCamposTipo();
  actualizarCamposEnvio();
  mostrarError("pedido-form-error");
  porId("pedidos-aviso").textContent = "";
  mostrarVista("pedido-nuevo-vista", "pedido-nuevo-titulo");
});

porId("pedido-form").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const boton = porId("pedido-guardar");
  if (boton.disabled) return;
  mostrarError("pedido-form-error");
  const tipo = porId("pedido-tipo").value;
  const referencia = porId("pedido-referencia").value.trim();
  const cliente = porId("pedido-cliente").value.trim();
  const envio = porId("pedido-envio").value;
  const destino = porId("pedido-destino").value.trim();
  const compromiso = porId("pedido-compromiso").value;
  const fechaCompromiso = compromiso ? new Date(`${compromiso}-05:00`) : null;
  if (!referencia || !cliente || !Object.hasOwn(tipos, tipo) || !Object.hasOwn(envios, envio) ||
      (envios[envio].requerido && !destino) ||
      (tipo === "programado" && !compromiso)) {
    mostrarError("pedido-form-error", "Completa la referencia, el cliente y los datos requeridos del pedido y su envío.");
    return;
  }
  if (fechaCompromiso && !Number.isFinite(fechaCompromiso.getTime())) {
    mostrarError("pedido-form-error", "Ingresa una fecha y hora de compromiso válidas.");
    return;
  }
  const creado = new Date().toISOString();
  const pedido = {
    id: referencia.normalize("NFC").toUpperCase(),
    referencia, cliente, tipo, envio, destino, creado,
    documento: porId("pedido-documento").value.trim(),
    llegada: porId("pedido-llegada").value.trim(),
    compromiso: fechaCompromiso?.toISOString() ?? "",
    notas: porId("pedido-notas").value.trim(),
    estado: "recibido",
    historial: [{ estado: "recibido", fecha: creado, nota: "Registro inicial." }],
  };
  boton.disabled = true;
  try {
    pedido.adjuntos = await prepararAdjuntos(porId("pedido-archivos").files);
    await guardarEnBase((almacen) => almacen.add(pedido));
    pedidos.push(pedido);
    versionEscaneo += 1;
    valoresDeGuia.clear();
    porId("pedido-escanear").disabled = true;
    porId("pedido-lectura-agencia").textContent = "";
    porId("pedido-texto-lectura").hidden = true;
    porId("pedido-texto-lectura").open = false;
    porId("pedido-texto-extraido").textContent = "";
    porId("pedido-form").reset();
    renderizarLista();
    renderizarDashboard();
    porId("pedidos-aviso").textContent = `Pedido ${referencia} registrado.`;
    if (!porId("pedido-nuevo-vista").hidden) {
      renderizarDetalle(pedido);
      mostrarVista("pedido-detalle-vista", "pedido-detalle-titulo");
    }
  } catch (error) {
    const mensaje = error?.name === "ConstraintError"
      ? "Ya existe un pedido con esa referencia."
      : error?.name === "Error" ? error.message : "No se pudo guardar el pedido en este navegador.";
    mostrarError("pedido-form-error", mensaje);
  } finally {
    boton.disabled = false;
  }
});

porId("pedido-actualizar-form").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const boton = porId("pedido-actualizar");
  if (boton.disabled || !pedidoActivo) return;
  mostrarError("pedido-actualizar-error");
  const id = pedidoActivo;
  const estado = porId("pedido-estado").value;
  const nota = porId("pedido-seguimiento-nota").value.trim();
  const archivos = porId("pedido-evidencia").files;
  const anterior = pedidos.find((pedido) => pedido.id === id);
  if (!Object.hasOwn(estados, estado) || (estado === anterior.estado && !nota && !archivos.length)) {
    mostrarError("pedido-actualizar-error", "Cambia el estado, escribe una nota o agrega un archivo.");
    return;
  }
  boton.disabled = true;
  try {
    const adjuntos = await prepararAdjuntos(archivos);
    let actualizado;
    await guardarEnBase((almacen) => {
      const lectura = almacen.get(id);
      lectura.onsuccess = () => {
        const actual = lectura.result;
        actualizado = {
          ...actual, estado,
          adjuntos: [...actual.adjuntos, ...adjuntos],
          historial: [...actual.historial, { estado, fecha: new Date().toISOString(), nota }],
        };
        almacen.put(actualizado);
      };
    });
    pedidos = pedidos.map((pedido) => pedido.id === id ? actualizado : pedido);
    renderizarLista();
    renderizarDashboard();
    if (pedidoActivo === id) renderizarDetalle(actualizado);
    porId("pedidos-aviso").textContent = `Seguimiento guardado para el pedido ${actualizado.referencia}.`;
  } catch (error) {
    mostrarError("pedido-actualizar-error", error?.name === "Error" ? error.message : "No se pudo guardar el seguimiento.");
  } finally {
    boton.disabled = false;
  }
});

async function iniciar() {
  try {
    base = await abrirBase();
    pedidos = await leerPedidos();
    renderizarLista();
    renderizarDashboard();
    porId("pedido-guardar").disabled = false;
    porId("cargar-ejemplos").disabled = false;
  } catch {
    mostrarError("pedidos-error", "No se pudo abrir el almacenamiento de pedidos. Abre el archivo en un navegador que permita guardar datos locales.");
  }
}

// Credenciales públicas y ficticias. Este flujo solo simula el inicio de sesión.
const cuentaDocente = { usuario: "docente", clave: "XialDemo2026" };
const claveSesionDemo = "xial-pedidos-acceso-docente";
const formularioAcceso = porId("acceso-form");
const campoUsuario = porId("acceso-usuario");
const campoClave = porId("acceso-clave");
const botonVerClave = porId("acceso-ver-clave");
let cargaAplicacion;

function mostrarAcceso(activo, enfocar = false) {
  porId("vista-acceso").hidden = activo;
  porId("vista-aplicacion").hidden = !activo;
  if (activo) {
    if (!cargaAplicacion) cargaAplicacion = iniciar();
    if (enfocar) porId("dashboard-titulo").focus();
  } else if (enfocar) {
    porId("acceso-titulo").focus();
  }
}

function mostrarClave(visible) {
  campoClave.type = visible ? "text" : "password";
  botonVerClave.textContent = visible ? "Ocultar" : "Mostrar";
  botonVerClave.setAttribute("aria-pressed", String(visible));
}

function leerSesionDemo() {
  try {
    return sessionStorage.getItem(claveSesionDemo) === cuentaDocente.usuario;
  } catch {
    return false;
  }
}

function guardarSesionDemo(activa) {
  try {
    if (activa) sessionStorage.setItem(claveSesionDemo, cuentaDocente.usuario);
    else sessionStorage.removeItem(claveSesionDemo);
  } catch {
    // Se puede usar la demostración aunque el navegador bloquee el estado de la sesión.
  }
}

porId("acceso-ejemplo-usuario").textContent = cuentaDocente.usuario;
porId("acceso-ejemplo-clave").textContent = cuentaDocente.clave;
botonVerClave.addEventListener("click", () => mostrarClave(campoClave.type === "password"));
formularioAcceso.addEventListener("input", () => mostrarError("acceso-error"));
formularioAcceso.addEventListener("submit", (evento) => {
  evento.preventDefault();
  if (campoUsuario.value.trim().toLowerCase() !== cuentaDocente.usuario || campoClave.value !== cuentaDocente.clave) {
    mostrarError("acceso-error", "Usuario o contraseña incorrectos. Usa la cuenta de demostración indicada.");
    campoClave.focus();
    return;
  }
  guardarSesionDemo(true);
  formularioAcceso.reset();
  mostrarError("acceso-error");
  mostrarClave(false);
  mostrarVista("dashboard-pedidos");
  mostrarAcceso(true, true);
});

porId("cerrar-acceso").addEventListener("click", () => {
  guardarSesionDemo(false);
  mostrarVista("dashboard-pedidos");
  mostrarAcceso(false, true);
});

mostrarAcceso(leerSesionDemo());
