// Pone el tema guardado antes de pintar nada, para que no se vea un instante el de siempre. Sin módulos: se carga
// bloqueando en <head>. El selector (tema.js) usa la misma clave y la misma lista.
(function () {
  var temas = ["espora", "papanoel", "reyes", "jersey", "fiesta"];
  var tema = "espora";
  try {
    var guardado = localStorage.getItem("regalo:tema");
    if (temas.indexOf(guardado) >= 0) tema = guardado;
  } catch (e) {
    // Sin almacenamiento: el de siempre.
  }
  document.documentElement.setAttribute("data-tema", tema);
})();
