"use strict";

let cargaLectorImagen;
let lectorImagen;
let colaOcr = Promise.resolve();

function nombresDeAgencia(texto) {
  const lineas = texto.normalize("NFC").split(/\r?\n/).map((linea) => linea.trim()).filter(Boolean);
  const etiqueta = /^(?:nombre (?:de la|del) )?(?:agencia(?: de transporte)?|transportista?)(?:\s*[:：]\s*|\s+|$)(.*)$/iu;
  const nombres = new Map();
  for (const [indice, linea] of lineas.entries()) {
    const coincidencia = etiqueta.exec(linea);
    if (!coincidencia) continue;
    const valor = (coincidencia[1] || lineas[indice + 1] || "")
      .replace(/^(?:R\.?\s*U\.?\s*C\.?\s*[:.]?\s*)?\d{11}\s*[-–—:]?\s*/iu, "")
      .replace(/^[A-Z.\s]{0,6}\d{11}\s*[-–—]\s*/iu, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!valor || valor.length > 200 || !/\p{L}/u.test(valor) || /^[^:]+:/u.test(valor) ||
        /^(?:no (?:aplica|indicado)|sin especificar|n\/?a)$/iu.test(valor)) continue;
    nombres.set(valor.toLocaleLowerCase("es-PE"), valor);
  }
  return [...nombres.values()];
}

function datosDeGuia(texto) {
  const lineas = texto.normalize("NFC").split(/\r?\n/).map((linea) => linea.trim()).filter(Boolean);
  const clave = (linea) => linea.normalize("NFD").replace(/\p{Diacritic}/gu, "").toUpperCase();
  const indices = lineas.map(clave);
  const empiezaDestinatario = indices.findIndex((linea) => /^(?:DATOS DEL )?(?:DESTINATARIO|RECEPTOR)(?:\s*[:：]|$)/.test(linea));
  const bloqueCliente = [];
  if (empiezaDestinatario >= 0) {
    for (const linea of lineas.slice(empiezaDestinatario + 1, empiezaDestinatario + 7)) {
      if (/^(?:DATOS DEL TRASLADO|DATOS DEL TRANSPORTE|PUNTO DE PARTIDA|PUNTO DE LLEGADA)/.test(clave(linea))) break;
      bloqueCliente.push(linea);
    }
  }
  const nombreEnBloque = bloqueCliente.map((linea, indice) => {
    const etiqueta = /^(?:DENOMINACI[ÓO]N?|RAZ[ÓO]N SOCIAL|NOMBRES?(?: Y APELLIDOS)?)(?:\s*[:：]\s*|\s+|$)(.*)$/iu.exec(linea);
    if (!etiqueta) return "";
    const nombre = etiqueta[1] || bloqueCliente[indice + 1] || "";
    return /\p{L}{2}/u.test(nombre) && !/^(?:DNI|RUC|ND)\b|:/iu.test(nombre) ? nombre : "";
  }).find(Boolean);
  const cliente = nombreEnBloque
    ?? lineas.map((linea) => /^(?:CLIENTE|DESTINATARIO|RECEPTOR)\s*[:：]\s*(.+)$/iu.exec(linea)?.[1]).find(Boolean)
    ?? "";
  const documento = bloqueCliente.map((linea) => /^(?:N\.?\s*D\.?|D\.?N\.?I\.?|R\.?U\.?C\.?|N[ÚU]MERO DE DOCUMENTO)\s*[:：]?\s*(\d{8,12})\b/iu.exec(linea)?.[1])
    .find(Boolean) ?? "";
  const etiquetaLlegada = /^(?:PUNTO\s+DE\s*LLEGADA|DIRECCI[ÓO]N DE DESTINO|DESTINO)(?!\s+DE LA GU[IÍ]A)(?:\s*[:：]\s*|\s+|$)/iu;
  const llegada = lineas.findIndex((linea) => etiquetaLlegada.test(linea));
  const destino = [];
  if (llegada >= 0) {
    const lugar = lineas[llegada].replace(etiquetaLlegada, "")
      .replace(/^\(\d{6}\s*[)IL!]*\s*[-–]\s*/i, "")
      .replace(/[\[|]\s*/g, " | ");
    if (lugar) destino.push(lugar);
    for (const direccion of lineas.slice(llegada + 1, llegada + 3)) {
      if (/^(?:[NM]RO\.?\s*C[ÓO][DN]|C[ÓO]DIGO|DESCRIPCI[ÓO]N|CANTIDAD|ITEM|\d+\s+[\w-]+\s|P[ÁA]GINA|OBSERVACIONES|REPRESENTACI[ÓO]N|DATOS\b)/iu.test(direccion) ||
          /^[\p{L}\s.]+:/u.test(direccion)) break;
      destino.push(direccion);
    }
  }
  const posiblesGuias = new Set();
  for (const linea of indices.slice(0, empiezaDestinatario < 0 ? 14 : empiezaDestinatario)) {
    for (const [, prefijo, numero] of linea.matchAll(/\b([A-Z][A-Z0-9]{3})\s*[-–]\s*(\d(?:[ \t]*\d){0,9})\b(?![ \t]*\d)/g)) {
      const correlativo = numero.replace(/\s/g, "");
      const serieAmbigua = /^T[0-9O]{3}$/.test(prefijo) && prefijo.includes("O");
      if (serieAmbigua && correlativo.length < 6) continue;
      posiblesGuias.add(`${serieAmbigua ? prefijo.replace(/O/g, "0") : prefijo}-${correlativo}`);
    }
  }
  const referencia = indices.some((linea) => /GUIA DE REMISION/.test(linea)) && posiblesGuias.size === 1
    ? posiblesGuias.values().next().value : "";
  return { referencia, cliente, documento, llegada: destino.join(" · "), agencias: nombresDeAgencia(texto) };
}

async function leerTextoPdf(archivo) {
  const tarea = globalThis.pdfjsLib.getDocument({
    data: new Uint8Array(await archivo.arrayBuffer()),
    useSystemFonts: true,
    useWasm: false,
    isEvalSupported: false,
  });
  const textos = [];
  try {
    const pdf = await tarea.promise;
    for (let pagina = 1; pagina <= pdf.numPages; pagina += 1) {
      const hoja = await pdf.getPage(pagina);
      const contenido = await hoja.getTextContent();
      const texto = contenido.items.map((item) => (item.str ?? "") + (item.hasEOL ? "\n" : "")).join("");
      if (texto.trim()) textos.push(texto);
      else {
        const viewport = hoja.getViewport({ scale: 2 });
        const lienzo = document.createElement("canvas");
        lienzo.width = Math.ceil(viewport.width);
        lienzo.height = Math.ceil(viewport.height);
        await hoja.render({ canvas: lienzo, viewport }).promise;
        textos.push(await reconocerTextoImagen(lienzo));
      }
    }
    return textos.join("\n");
  } finally {
    await tarea.destroy();
  }
}

function cargarModuloOcr() {
  if (cargaLectorImagen) return cargaLectorImagen;
  cargaLectorImagen = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "lectura-pdf/ocr-offline.js";
    script.onload = resolve;
    script.onerror = () => {
      script.remove();
      cargaLectorImagen = undefined;
      reject(new Error("No se pudo cargar el lector de guías escaneadas."));
    };
    document.head.append(script);
  });
  return cargaLectorImagen;
}

async function iniciarLectorImagen() {
  await cargarModuloOcr();
  const { worker, spa } = globalThis.xialOcrDatos;
  const url = URL.createObjectURL(new Blob([worker], { type: "text/javascript" }));
  try {
    const modelo = Uint8Array.from(atob(spa), (caracter) => caracter.charCodeAt(0));
    let rechazar;
    const fallo = new Promise((_, reject) => { rechazar = reject; });
    const inicio = globalThis.Tesseract.createWorker([{ code: "spa", data: modelo }], 1, {
      workerPath: url, workerBlobURL: false, cacheMethod: "none", gzip: false,
      errorHandler: (error) => rechazar(new Error(String(error))),
    });
    return await Promise.race([inicio, fallo]);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function reconocerTextoImagen(imagen, imagenMejorada = imagen) {
  const trabajo = colaOcr.then(async () => {
    if (!lectorImagen) lectorImagen = iniciarLectorImagen();
    let worker;
    try {
      worker = await lectorImagen;
      await worker.setParameters({ tessedit_pageseg_mode: "6" });
      const primero = (await worker.recognize(imagen)).data.text;
      const puntuar = (texto) => {
        const { agencias, ...datos } = datosDeGuia(texto);
        return Object.values(datos).filter(Boolean).length + Number(agencias.length === 1);
      };
      const puntuacion = puntuar(primero);
      const referenciaPendiente = /gu[ií]a\s+de\s+remisi[oó]n/iu.test(primero) && !datosDeGuia(primero).referencia;
      if (puntuacion >= 3 && !referenciaPendiente) return primero;
      await worker.setParameters({ tessedit_pageseg_mode: "4" });
      const alternativo = (await worker.recognize(imagenMejorada)).data.text;
      if (puntuar(alternativo) >= 3 && (!referenciaPendiente || datosDeGuia(alternativo).referencia)) {
        return puntuar(alternativo) > puntuacion || (puntuacion === 0 && !primero.trim()) ? alternativo : primero;
      }
      await worker.setParameters({ tessedit_pageseg_mode: "11" });
      const automatico = (await worker.recognize(imagenMejorada)).data.text;
      return [primero, alternativo, automatico].sort((a, b) => puntuar(b) - puntuar(a))[0];
    } catch (error) {
      lectorImagen = undefined;
      await worker?.terminate();
      throw error;
    }
  });
  colaOcr = trabajo.catch(() => {});
  return trabajo;
}

async function leerTextoImagen(archivo) {
  if (typeof createImageBitmap !== "function") return reconocerTextoImagen(archivo);
  const captura = await createImageBitmap(archivo);
  try {
    const ladoMayor = Math.max(captura.width, captura.height);
    const escala = Math.min(3200 / ladoMayor, Math.max(1, 2400 / ladoMayor));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(captura.width * escala));
    lienzo.height = Math.max(1, Math.round(captura.height * escala));
    const contexto = lienzo.getContext("2d");
    contexto.fillStyle = "#fff";
    contexto.fillRect(0, 0, lienzo.width, lienzo.height);
    contexto.imageSmoothingQuality = "high";
    contexto.drawImage(captura, 0, 0, lienzo.width, lienzo.height);
    return await reconocerTextoImagen(archivo, lienzo);
  } finally {
    captura.close();
  }
}
