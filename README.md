# XIAL Pedidos · Demostración académica

Aplicación web de Corporación Xial SAC para registrar pedidos por cliente y seguir su atención. Proyecto académico de la Maestría en Inteligencia Artificial para la Administración de la Universidad Nacional Mayor de San Marcos.

## Funcionalidades

- Dashboard con pedidos de **Tienda** y **Agencia** y conteos de abiertos, urgentes y vencidos.
- Registro de pedidos urgentes, para agencia y programados. Tipos de envío para agencia, dirección específica, tienda, recojo en almacén y otros.
- Filtros por tipo de pedido, tipo de envío y estado. Búsqueda por referencia, cliente o destino. Actualización de estados con historial y notas.
- Adjuntos JPG, PNG, WebP y PDF de hasta 10 MB por archivo. Vista previa, impresión y descarga desde el detalle de un pedido.
- Lectura de guías PDF y reconocimiento de texto en fotos, capturas y PDF escaneados. El formulario propone los datos que logra identificar, como referencia, destinatario, documento, punto de llegada y agencia. Revisa los campos antes de guardar.

## Ejecutar la demostración

1. Abre `index.html` en un navegador actualizado.
2. Ingresa con el usuario ficticio `docente` y la contraseña `XialDemo2026`. La sesión se mantiene al recargar la pestaña y finaliza con **Cerrar sesión**. El acceso es una simulación pública y no protege datos reales.
3. En **Dashboard**, pulsa **Cargar pedidos ficticios**. Se incluyen tres pedidos de ejemplo. Puedes pulsar el botón otra vez sin duplicarlos.
4. En **Registrar pedidos**, ingresa datos ficticios. Para probar el lector, adjunta una guía ficticia o pega una captura en el recuadro indicado. Usa **Ver texto reconocido** para revisar la lectura.
5. En **Estado de pedidos**, abre **Ver detalle** para actualizar la atención o revisar e imprimir un adjunto.

## Publicar en GitHub Pages

1. Sube el contenido de esta carpeta al nivel superior de la fuente de publicación. Conserva la estructura de `lectura-pdf/` e incluye el archivo oculto `.nojekyll`.
2. En **Settings → Pages**, elige **Deploy from a branch** y selecciona la rama y carpeta donde se encuentre `index.html`. Para un repositorio nuevo con estos archivos en la raíz, selecciona `main` y `/ (root)`.
3. Usa la URL que muestre GitHub Pages para abrir la aplicación. Las rutas de los recursos son relativas y funcionan bajo una ruta de proyecto.

Consulta la [guía oficial de GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site).

## Tecnología y almacenamiento

HTML, CSS y JavaScript. PDF.js procesa los PDF y Tesseract.js con tessdata_fast en español reconoce texto en imágenes. Los motores y el modelo se incluyen en `lectura-pdf/`, junto con sus licencias Apache 2.0. La lectura usa los archivos seleccionados en el navegador y funciona sin API ni servicios de reconocimiento externos.

GitHub Pages aloja archivos estáticos. La aplicación no requiere backend. Los pedidos, el historial y los adjuntos se guardan en IndexedDB en el navegador. La demostración usa su propia base local y no importa registros de otras versiones. Cada navegador y origen conserva su propio historial, por lo que abrir el archivo local y abrir la URL publicada da acceso a almacenamientos distintos. Compartir registros o sincronizarlos entre dispositivos requeriría un backend.
