window.STORY = {
  id: "el-faro",
  title: "Caso: El Faro",
  subtitle: "Detective Mora, Lucía, Hugo, Carmen, Tú",
  start: "intro",
  characters: {
    mora: { name: "Detective Mora", color: "#4f6f64", initial: "M" },
    lucia: { name: "Lucía", color: "#d96c5c", initial: "L" },
    hugo: { name: "Hugo", color: "#5c8fd9", initial: "H" },
    carmen: { name: "Carmen", color: "#7a9a6a", initial: "C" },
    yo: { name: "Tú", color: "#2f5f5a", initial: "T" }
  },
  // Modo 100% abierto: solo hay guion para la presentación y para el cierre.
  // En medio, el jugador escribe a quien quiera y la historia avanza con las
  // pistas que va descubriendo (ver worker/src/stories/el-faro.js).
  nodes: {
    intro: {
      messages: [
        {
          from: "mora",
          text: "Buenas noches. Gracias por entrar. Soy el detective Mora. Necesito una cabeza fría en este chat.",
          delay: 500
        },
        {
          from: "mora",
          text: "Esta noche ha muerto Álvaro Vega, socio del restaurante El Faro, en el almacén de la cocina. Había tres personas con él durante la cena: Lucía (su socia), Hugo (camarero) y Carmen (su pareja).",
          delay: 1400
        },
        {
          from: "mora",
          text: "La versión oficial es un accidente. Yo no me lo creo. Quiero que observes cómo hablan y me digas dónde huele raro.",
          delay: 1400
        },
        {
          from: "mora",
          text: "Les he dicho que este grupo es para aclarar horarios. No saben que sospecho de uno de ellos.",
          delay: 1200
        },
        {
          from: "mora",
          text: "Os he reunido aquí para cerrar el parte. Necesito la cronología de la noche, sin adornos.",
          delay: 900
        },
        { from: "lucia", text: "Yo llegué a las 21:30. Álvaro y yo discutimos por los pagos del local, sí, pero luego me fui a la terraza a fumar.", delay: 1400 },
        { from: "lucia", text: "No volví a entrar hasta que oí el golpe. Lo juro.", delay: 900 }
      ],
      system: "Tu turno: elige a quién escribir y pregunta lo que quieras. Si te atascas, pregunta a Mora."
    },

    ending_good: {
      messages: [
        { from: "mora", text: "Hugo, quédate donde estás. Vamos a continuar esto en comisaría.", delay: 1000 },
        { from: "mora", text: "Caso cerrado. Gracias a tus preguntas, las versiones se rompieron solas.", delay: 900 },
        {
          from: "mora",
          text: "Resumen: Hugo apagó la cámara a las 22:10, entró a la cocina, discutió con Álvaro y lo empujó. Lucía vio la entrada, Carmen vio la salida. La coartada de Hugo se cayó por los tiempos.",
          delay: 1400
        },
        {
          from: "mora",
          text: "Moraleja de detective: en un grupo, el que más seguro suena suele ser el que más necesita que le creas.",
          delay: 1200
        }
      ],
      end: {
        title: "Caso resuelto",
        text: "Descubriste la contradicción clave: Hugo dijo que la cocina estuvo cerrada, pero dos testigos lo situaron dentro en la ventana de los 8 minutos sin cámara."
      }
    }
  }
};
