// Limpieza y límites de los textos que escribe la gente. Común al navegador (para avisar antes de enviar) y al Worker
// (que es quien manda): NFC, sin caracteres de control ni marcas de dirección, espacios recortados y longitudes en
// caracteres (puntos de código), no en bytes.

export const LIMITES = Object.freeze({
  nombre: 40,
  evento: 80,
  mensaje: 500,
  presupuesto: 40,
  ideas: 12,
  idea: 300,
  participantes: 40,
  exclusiones: 200,
});

/** Error de datos con un código y unos parámetros para que la web pueda mostrarlo en cualquier idioma. */
export class ErrorDatos extends Error {
  constructor(mensaje, codigo = "datos", datos = {}) {
    super(mensaje);
    this.name = "ErrorDatos";
    this.codigo = codigo;
    this.datos = datos;
  }
}

// Nombres de los campos en los mensajes en castellano.
const CAMPOS = { nombre: "El nombre", evento: "El nombre del sorteo", presupuesto: "El presupuesto", mensaje: "El mensaje" };

// Controles C0/C1 y marcas/aislamientos bidireccionales (que permiten disfrazar textos). Se conservan el ZWJ y los
// selectores de variación, que hacen falta para los emojis compuestos.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export const longitud = (texto) => [...texto].length;

/** Limpia un texto. En una línea: los saltos y tabuladores pasan a ser espacios y se juntan los espacios seguidos. */
export function limpia(valor, { multilinea = false } = {}) {
  if (valor === undefined || valor === null) return "";
  if (typeof valor !== "string") throw new ErrorDatos("Hay un dato que no es texto.", "no_texto");
  let texto = valor.normalize("NFC").replace(/\r\n?/g, "\n");
  if (multilinea) {
    texto = texto
      .replace(/\t/g, " ")
      .split("\n")
      .map((linea) => linea.replace(CONTROL, "").replace(/ {2,}/g, " ").trimEnd())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n");
  } else {
    texto = texto.replace(/[\t\n\v\f]/g, " ").replace(CONTROL, "").replace(/\s+/g, " ");
  }
  return texto.trim();
}

/**
 * Texto con nombre de campo y límite. Devuelve null si está vacío y no es obligatorio.
 * @param {unknown} valor
 * @param {keyof CAMPOS} campo nombre, evento, presupuesto o mensaje
 * @param {number} maximo caracteres
 */
export function texto(valor, campo, maximo, { obligatorio = false, multilinea = false } = {}) {
  const limpio = limpia(valor, { multilinea });
  if (!limpio) {
    if (obligatorio) throw new ErrorDatos(`${CAMPOS[campo]} no puede estar vacío.`, "vacio", { campo });
    return null;
  }
  if (longitud(limpio) > maximo) {
    throw new ErrorDatos(`${CAMPOS[campo]} puede tener como mucho ${maximo} caracteres.`, "largo", { campo, max: maximo });
  }
  return limpio;
}

export const nombrePersona = (valor) => texto(valor, "nombre", LIMITES.nombre, { obligatorio: true });
export const nombreEvento = (valor) => texto(valor, "evento", LIMITES.evento, { obligatorio: true });
export const presupuesto = (valor) => texto(valor, "presupuesto", LIMITES.presupuesto);
export const mensaje = (valor) => texto(valor, "mensaje", LIMITES.mensaje, { multilinea: true });

/** Clave para detectar nombres repetidos sin distinguir mayúsculas ni tildes: «José Luis» = «jose  luis». */
export function claveNombre(nombre) {
  return limpia(nombre)
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLocaleLowerCase("es")
    .normalize("NFC");
}

/** Lista de ideas: acepta una lista o un texto con una idea por línea; quita las vacías. */
export function ideas(valor) {
  if (valor === undefined || valor === null) return [];
  const lista = typeof valor === "string" ? valor.split(/\r?\n/) : valor;
  if (!Array.isArray(lista)) throw new ErrorDatos("Las ideas tienen que ser una lista.", "ideas_lista");
  const limpias = [];
  for (const idea of lista) {
    const limpia1 = limpia(idea);
    if (!limpia1) continue;
    if (longitud(limpia1) > LIMITES.idea) throw new ErrorDatos(`Cada idea puede tener como mucho ${LIMITES.idea} caracteres.`, "idea_larga", { max: LIMITES.idea });
    limpias.push(limpia1);
  }
  if (limpias.length > LIMITES.ideas) throw new ErrorDatos(`Puedes apuntar como mucho ${LIMITES.ideas} ideas.`, "muchas_ideas", { max: LIMITES.ideas });
  return limpias;
}

/** Para quién es el sorteo. Solo cambia los textos; sin valor, «familia» (como todos los sorteos antiguos). */
export const GRUPOS = Object.freeze(["familia", "amigos", "trabajo"]);
export function grupo(valor) {
  if (valor === undefined || valor === null || valor === "") return "familia";
  if (!GRUPOS.includes(valor)) throw new ErrorDatos("El grupo tiene que ser familia, amigos o trabajo.", "grupo");
  return valor;
}

/**
 * Fecha del sorteo (AAAA-MM-DD) o null. No se admiten fechas de hace más de 30 días ni a más de un año vista:
 * la fecha marca cuándo se borran los datos.
 */
export function fecha(valor, hoy = new Date()) {
  if (valor === undefined || valor === null || valor === "") return null;
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw new ErrorDatos("La fecha no es válida.", "fecha_mala");
  const [a, m, d] = valor.split("-").map(Number);
  const instante = Date.UTC(a, m - 1, d);
  const comprobada = new Date(instante);
  if (comprobada.getUTCFullYear() !== a || comprobada.getUTCMonth() !== m - 1 || comprobada.getUTCDate() !== d) {
    throw new ErrorDatos("La fecha no es válida.", "fecha_mala");
  }
  const dia = 86_400_000;
  const hoyUtc = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate());
  if (instante < hoyUtc - 30 * dia) throw new ErrorDatos("La fecha ya ha pasado: pon una fecha de las próximas semanas.", "fecha_pasada");
  if (instante > hoyUtc + 366 * dia) throw new ErrorDatos("La fecha puede estar como mucho a un año vista.", "fecha_lejana");
  return valor;
}
