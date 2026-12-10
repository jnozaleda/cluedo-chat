window.STORY = {
  id: "el-faro",
  title: "Caso: El Faro",
  subtitle: "Grupo · Mora, Lucía, Hugo, Carmen y tú",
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
        { from: "mora", text: "Hola. Soy el detective Mora. Gracias por echarme una mano.", delay: 500 },
        {
          from: "mora",
          text: "Esta noche ha muerto Álvaro Vega, socio del restaurante El Faro. Lo encontraron en el almacén de la cocina. Dicen que fue un accidente. Yo creo que alguien lo mató.",
          delay: 1400
        },
        {
          from: "mora",
          text: "En este grupo están las tres personas que cenaron con él: Lucía (su socia), Hugo (el camarero) y Carmen (su pareja). Uno de ellos miente.",
          delay: 1400
        },
        {
          from: "mora",
          text: "Tú eres mi ayudante: tú haces las preguntas y yo te echo un cable si te atascas. Tu misión: descubrir quién lo hizo.",
          delay: 1300
        },
        { from: "mora", text: "Lucía, Hugo, Carmen: mi ayudante os va a hacer unas preguntas para aclarar horarios. Contestad sin adornos.", delay: 1100 },
        { from: "hugo", text: "Claro, lo que haga falta.", delay: 800 },
        { from: "carmen", text: "Vale. Solo quiero entender qué pasó.", delay: 900 },
        { from: "lucia", text: "Yo llegué a las 21:30. Álvaro y yo discutimos por los pagos del local, sí, pero luego me fui a la terraza a fumar. No volví a entrar hasta que oí el golpe.", delay: 1400 }
      ],
      system: "Te toca. Con los botones de abajo eliges a quién le escribes: a todos o a alguien en concreto. Por ejemplo, a todos: «¿Dónde estabais cuando murió Álvaro?». Si no sabes qué preguntar, escribe a Mora. (Si quieres que te avise de cada pista, activa el modo pistas en el botón «?».)"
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
