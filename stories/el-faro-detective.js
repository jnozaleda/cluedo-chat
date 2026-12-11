// Modo "Solo con Mora": tú diriges el caso por chat y Mora es quien se mueve.
// Los lugares y los tiempos de viaje deben coincidir con los del Worker
// (worker/src/stories/el-faro-detective.js).
window.DETECTIVE_STORY = {
  id: "el-faro",
  title: "Caso: El Faro · Solo con Mora",
  start: { clock: 8 * 60, location: "comisaria" }, // minutos desde medianoche
  deadline: 20 * 60,
  mora: { name: "Detective Mora", color: "#4f6f64", initial: "M" },

  places: {
    comisaria: { name: "Comisaría", who: "Informe del forense" },
    faro: { name: "El Faro", who: "Hugo · cámara · puerta de servicio" },
    casa_lucia: { name: "Casa de Lucía", who: "Lucía" },
    casa_carmen: { name: "Casa de Carmen", who: "Carmen" }
  },
  people: { lucia: "Lucía", hugo: "Hugo", carmen: "Carmen" },
  exams: {
    forense: "el informe del forense",
    camara: "la cámara del pasillo",
    puerta: "la puerta de servicio"
  },
  travel: {
    "comisaria|faro": 60,
    "comisaria|casa_lucia": 20,
    "comisaria|casa_carmen": 40,
    "casa_lucia|casa_carmen": 45,
    "casa_lucia|faro": 50,
    "casa_carmen|faro": 30
  },

  intro: [
    "Buenos días. Soy Mora. Me han dicho que desde hoy llevas tú el caso de El Faro y que yo soy tus piernas.",
    "Resumen: anoche murió Álvaro Vega, socio del restaurante El Faro. Apareció en el almacén de la cocina con un golpe en la nuca. La versión oficial es que resbaló.",
    "En la cena estaban Lucía (su socia), Hugo (el camarero) y Carmen (su pareja). A las 20:00 el juez lo archiva como accidente si no le llevamos algo mejor.",
    "Estoy en comisaría, con el informe del forense sin leer. Hugo está en El Faro (1 h en coche), Lucía en su casa (20 min) y Carmen en la suya (40 min).",
    "Yo no muevo un dedo sin que me lo digas. ¿Por dónde empiezo?"
  ],
  introSystem:
    "Te toca. Escríbele a Mora qué tiene que hacer, por ejemplo: «Lee el informe del forense» o «Ve a casa de Lucía y pregúntale qué pasó anoche». Mientras conduce o interroga puedes seguir escribiéndole, pero no sabrá nada nuevo hasta que acabe. Si te atascas, toca la bombilla 💡.",

  endings: {
    solved: {
      messages: [
        "Hugo ha confesado. Me lo llevo a comisaría.",
        "Resumen: apagó la cámara a las 22:10, entró por la puerta de servicio, discutió con Álvaro y lo empujó. Lucía le vio entrar y Carmen le vio salir. Se le cayó la coartada por los tiempos.",
        "Buen trabajo. Yo solo conduje."
      ],
      title: "Caso resuelto",
      text: "Resolviste el caso antes de que el juez lo archivara."
    },
    timeout: {
      messages: [
        "Son las 20:00. El juez ha archivado el caso como accidente.",
        "Me fastidia: alguien mintió y esta noche duerme tranquilo."
      ],
      title: "Caso archivado",
      text: "Se acabó el tiempo. Toca uno de tus mensajes para volver atrás, o reinicia y prueba otra ruta: cada viaje cuenta."
    }
  },

  // Botón 💡 (igual que en el chat de grupo): la primera etapa cuyo "until"
  // aún no tienes. La 1.ª vez, pista suave; la 2.ª, muy clara.
  hints: [
    {
      id: "horarios",
      until: "cocina_cerrada",
      skipIf: ["carmen_vio", "lucia_vio"],
      tips: [
        "Empieza por saber dónde estaba cada uno. Hugo está en El Faro.",
        "Escribe a Mora: «Ve a El Faro y pregúntale a Hugo dónde estaba a las 22:10 y si alguien pudo entrar en la cocina»."
      ]
    },
    {
      id: "carmen",
      until: "carmen_vio",
      tips: [
        (d) => d.has("voces")
          ? "Carmen oyó voces en la cocina. Que Mora insista: ¿vio salir a alguien?"
          : "Carmen estaba cerca de la cocina. Manda a Mora a preguntarle dónde estaba y qué oyó.",
        "Escribe a Mora: «Ve a casa de Carmen y dile que Hugo asegura que la cocina estaba cerrada. ¿Vio salir a alguien de allí?»"
      ]
    },
    {
      id: "lucia",
      until: "lucia_vio",
      tips: [
        "Lucía dice que estuvo en la terraza. ¿Qué se ve desde allí? (En El Faro, Mora puede mirar la puerta de servicio.)",
        "Escribe a Mora: «Ve a casa de Lucía, tranquilízala y pregúntale si desde la terraza vio entrar a alguien por la puerta de servicio»."
      ]
    },
    {
      id: "hugo",
      until: "confesion",
      tips: [
        "Ya tienes dos testigos contra la versión de Hugo. Es el momento de confrontarle.",
        "Escribe a Mora: «Ve a El Faro y dile a Hugo que Lucía le vio entrar y Carmen salir a las 22:18. Que vacíe el bolsillo del delantal»."
      ]
    }
  ]
};
