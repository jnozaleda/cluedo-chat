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
        }
      ],
      choices: [
        { text: "Entendido. Empecemos.", next: "lucia_entry", clue: null },
        { text: "¿De qué murió exactamente?", next: "cause", clue: null }
      ]
    },

    cause: {
      messages: [
        {
          from: "mora",
          text: "Golpe en la nuca. Alguien dice que resbaló. Pero la cámara del pasillo se apagó justo ocho minutos. Demasiada casualidad.",
          delay: 900
        }
      ],
      choices: [
        { text: "Vale. Quiero escucharles.", next: "lucia_entry", clue: "La cámara del pasillo estuvo apagada 8 minutos." }
      ]
    },

    lucia_entry: {
      messages: [
        {
          from: "mora",
          text: "Os he reunido aquí para cerrar el parte. Necesito la cronología de la noche, sin adornos.",
          delay: 700
        },
        { from: "lucia", text: "Yo llegué a las 21:30. Álvaro y yo discutimos por los pagos del local, sí, pero luego me fui a la terraza a fumar.", delay: 1400 },
        { from: "lucia", text: "No volví a entrar hasta que oí el golpe. Lo juro.", delay: 900 }
      ],
      choices: [
        { text: "¿Alguien vio a Lucía en la terraza?", next: "ask_terraza", clue: "Lucía dice que estuvo fumando en la terraza." },
        { text: "¿De qué iba la discusión?", next: "ask_discusion", clue: null }
      ]
    },

    ask_discusion: {
      messages: [
        { from: "lucia", text: "De dinero. Álvaro quería sacarme de la sociedad. Había descubierto que moví unas facturas, vale. Pero yo no le haría daño.", delay: 1100 },
        { from: "mora", text: "Móvil para una discusión. Lo anoto.", delay: 800 }
      ],
      choices: [
        { text: "¿Alguien puede confirmar que Lucía estuvo fuera?", next: "ask_terraza", clue: "Lucía tenía un conflicto de dinero con Álvaro." }
      ]
    },

    ask_terraza: {
      messages: [
        { from: "hugo", text: "Yo la vi salir. Eso es verdad. Estaba muy alterada.", delay: 1200 },
        { from: "hugo", text: "Yo estuve en barra toda la noche. La cocina estaba cerrada, nadie entró por allí.", delay: 1000 }
      ],
      choices: [
        { text: "Hugo, ¿seguro que no entraste a la cocina?", next: "press_hugo", clue: "Hugo dice que la cocina estuvo cerrada toda la noche." },
        { text: "Carmen, ¿tú dónde estabas?", next: "ask_carmen", clue: null }
      ]
    },

    press_hugo: {
      messages: [
        { from: "hugo", text: "Seguro. Yo controlaba la puerta. Además, la cerré yo mismo a las 22:00.", delay: 1000 },
        { from: "carmen", text: "…", delay: 700 },
        { from: "carmen", text: "Eso no es verdad.", delay: 900 }
      ],
      choices: [
        { text: "¿Qué viste, Carmen?", next: "carmen_reveal", clue: "Hugo afirma que cerró la cocina a las 22:00." }
      ]
    },

    ask_carmen: {
      messages: [
        { from: "carmen", text: "En el baño del pasillo. Me estaba lavando las manos cuando oí voces dentro de la cocina.", delay: 1200 },
        { from: "carmen", text: "Voces de hombres. Y luego un ruido seco.", delay: 900 }
      ],
      choices: [
        { text: "¿Hugo, no decías que la cocina estaba cerrada?", next: "carmen_reveal", clue: "Carmen oyó voces de hombres en la cocina." }
      ]
    },

    carmen_reveal: {
      messages: [
        { from: "carmen", text: "Vi a Hugo salir de la cocina a las 22:18. Iba pálido. Se guardó algo en el bolsillo del delantal.", delay: 1200 },
        { from: "hugo", text: "¿Qué? Carmen, estás inventando esto para cubrirte.", delay: 800 },
        { from: "hugo", text: "Tú y Álvaro llevabais semanas fatal. ¡Todo el mundo lo sabe!", delay: 900 },
        { from: "lucia", text: "Yo… vi a Hugo entrar antes de las 22:15. Desde la terraza se ve la puerta de servicio.", delay: 1200 }
      ],
      choices: [
        { text: "Pedir a Hugo que vacíe los bolsillos.", next: "search_hugo", clue: "Carmen vio a Hugo salir de la cocina a las 22:18." },
        { text: "Preguntar a Lucía por qué no lo dijo antes.", next: "lucia_delay", clue: "Lucía vio a Hugo entrar por la puerta de servicio." }
      ]
    },

    lucia_delay: {
      messages: [
        { from: "lucia", text: "Porque tengo miedo. Hugo y Álvaro se llevaban mal desde hace meses. Y porque yo tenía mi propia discusión… pensé que me culparían a mí.", delay: 1300 },
        { from: "mora", text: "Entiendo el miedo. Pero esto cambia la cronología.", delay: 800 }
      ],
      choices: [
        { text: "Hugo, vacía los bolsillos ahora.", next: "search_hugo", clue: "Lucía calló por miedo a ser sospechosa." }
      ]
    },

    search_hugo: {
      messages: [
        { from: "hugo", text: "Esto es absurdo. No tenéis derecho.", delay: 1000 },
        { from: "mora", text: "Hugo. La cámara se apagó a las 22:10. Tú dices que cerraste a las 22:00. Carmen te vio salir a las 22:18. Y Lucía te vio entrar.", delay: 1400 },
        { from: "mora", text: "Dame el delantal.", delay: 700 },
        { from: "hugo", text: "…", delay: 1200 },
        { from: "hugo", text: "Vale. Fue un accidente.", delay: 900 }
      ],
      choices: [
        { text: "¿Qué pasó dentro de la cocina?", next: "confession", clue: "Hugo llevaba la llave de la cámara en el bolsillo." }
      ]
    },

    confession: {
      messages: [
        { from: "hugo", text: "Álvaro me iba a despedir. Llevaba meses humillándome. Solo quería asustarle, que me escuchara.", delay: 1200 },
        { from: "hugo", text: "Apagué la cámara para hablar sin que quedara grabado. Discutimos. Me empujó y yo le empujé. Se cayó mal.", delay: 1400 },
        { from: "hugo", text: "Cuando vi que no se movía… me entró el pánico y cerré la puerta.", delay: 1000 },
        { from: "mora", text: "Hugo, quédate donde estás. Vamos a continuar esto en comisaría.", delay: 1000 }
      ],
      choices: [
        { text: "Cerrar el caso.", next: "ending_good", clue: "Hugo confesó: apagó la cámara y empujó a Álvaro." }
      ]
    },

    ending_good: {
      messages: [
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
