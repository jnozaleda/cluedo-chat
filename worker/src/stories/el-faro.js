/**
 * "Manual" del caso El Faro para el modo 100% abierto.
 *
 * Vive en el Worker (no en la web) para que:
 *  - nadie pueda usar el proxy para otra cosa que no sea este juego, y
 *  - cada personaje reciba SOLO lo que sabe (Mora no sabe quién es el culpable).
 *
 * Cómo avanza la historia: con PISTAS. Cada respuesta de un personaje dice qué
 * pistas de la lista ha revelado. Tres son "clave" y desbloquean el final:
 *   lucia_vio   -> Lucía cuenta que vio a Hugo entrar.
 *   carmen_vio  -> Carmen cuenta que vio a Hugo salir.
 *   confesion   -> Hugo confiesa (solo posible con las dos anteriores).
 */

export const CLUES = {
  camara: {
    by: ["mora"],
    text: "La cámara del pasillo estuvo apagada 8 minutos, de 22:10 a 22:18.",
    hint: "Mora explica que la cámara del pasillo se apagó de 22:10 a 22:18.",
  },
  terraza: {
    by: ["lucia"],
    text: "Lucía dice que estuvo fumando en la terraza hasta que oyó el golpe.",
    hint: "Lucía dice que estuvo en la terraza fumando.",
  },
  discusion: {
    by: ["lucia", "mora"],
    text: "Lucía discutió con Álvaro por dinero: él quería sacarla de la sociedad.",
    hint: "Se cuenta que Álvaro quería sacar a Lucía de la sociedad (por unas facturas).",
  },
  cocina_cerrada: {
    by: ["hugo"],
    text: "Hugo dice que estuvo en la barra y que cerró la cocina a las 22:00.",
    hint: "Hugo afirma que cerró la cocina a las 22:00 o que nadie entró.",
  },
  pareja: {
    by: ["carmen", "hugo"],
    text: "Carmen y Álvaro llevaban semanas mal.",
    hint: "Se cuenta que Carmen y Álvaro llevaban semanas mal.",
  },
  voces: {
    by: ["carmen"],
    text: "Carmen oyó voces de hombres en la cocina y luego un ruido seco.",
    hint: "Carmen cuenta que oyó voces de hombres en la cocina y un ruido seco.",
  },
  lucia_vio: {
    by: ["lucia"],
    key: true,
    text: "Lucía vio a Hugo entrar por la puerta de servicio antes de las 22:15.",
    hint: "Lucía confiesa que vio a Hugo entrar por la puerta de servicio.",
  },
  carmen_vio: {
    by: ["carmen"],
    key: true,
    text: "Carmen vio a Hugo salir de la cocina a las 22:18, pálido, guardándose algo en el delantal.",
    hint: "Carmen confiesa que vio a Hugo salir de la cocina a las 22:18.",
  },
  // Solo en el modo "Solo con Mora": las encuentra Mora examinando cosas.
  forense: {
    by: [],
    text: "El forense: el golpe en la nuca es de una caída hacia atrás tras un empujón. Nada indica que resbalara.",
  },
  puerta_vista: {
    by: [],
    text: "Desde la terraza de El Faro se ve de lleno la puerta de servicio de la cocina.",
  },
  confesion: {
    by: ["hugo"],
    key: true,
    requires: ["lucia_vio", "carmen_vio"],
    text: "Hugo confesó: apagó la cámara, discutió con Álvaro y lo empujó. Álvaro cayó mal.",
    hint: "Hugo admite que entró en la cocina y empujó a Álvaro.",
  },
};

const PUBLIC_FACTS = `
- Esta noche ha muerto Álvaro Vega, socio del restaurante El Faro. Apareció en el almacén de la cocina, tras el cierre, con un golpe en la nuca.
- En la cena estaban: Lucía (socia de Álvaro), Hugo (camarero y amigo de Álvaro) y Carmen (pareja de Álvaro).
- La versión oficial, por ahora, es que fue un accidente: que resbaló.
- El detective Mora ha creado este grupo de chat diciendo que es "para aclarar horarios y cerrar el parte".
- "Tú" es una persona de confianza que Mora ha añadido al grupo para que le ayude a encontrar contradicciones.`.trim();

/** Lo que sabe cada personaje según lo que ya se ha descubierto (d = Set de ids). */
const CHARACTERS = {
  mora: {
    name: "Detective Mora",
    persona: `Eres el detective Mora. Tranquilo, seco, frases cortas, algo de ironía. Diriges la conversación y proteges a "Tú", que es tu ayudante. También le orientas si se atasca.`,
    knowledge(d) {
      const k = [
        "- La cámara del pasillo de la cocina se apagó a las 22:10 y estuvo apagada 8 minutos (hasta las 22:18). Te parece demasiada casualidad. Puedes contarlo.",
        "- No crees que fuera un accidente. Sabes que Lucía tenía un conflicto de dinero con Álvaro (él quería sacarla de la sociedad).",
      ];
      if (d.has("confesion")) {
        k.push("- Hugo ha confesado. El caso está cerrado; Hugo irá a comisaría. Agradece la ayuda.");
        return k.join("\n");
      }
      k.push("- NO sabes quién fue y no tienes pruebas contra nadie. Nunca acusas sin pruebas ni dices quién crees que fue.");
      if (d.has("carmen_vio")) k.push("- Carmen ha dicho que vio a Hugo salir de la cocina a las 22:18.");
      if (d.has("lucia_vio")) k.push("- Lucía ha dicho que vio a Hugo entrar por la puerta de servicio antes de las 22:15.");
      // Pistas para orientar al jugador si se atasca (sin dar la solución).
      const next = [];
      if (!d.has("cocina_cerrada")) next.push("pedir a cada uno dónde estaba, sobre todo a Hugo");
      if (!d.has("voces") && !d.has("carmen_vio")) next.push("preguntar a Carmen dónde estaba y qué oyó");
      if (!d.has("carmen_vio") && d.has("voces")) next.push("insistir a Carmen en si vio salir a alguien de la cocina");
      if (!d.has("lucia_vio")) next.push("preguntar a Lucía qué se ve desde la terraza (la puerta de servicio) y tranquilizarla");
      if (d.has("lucia_vio") && d.has("carmen_vio")) next.push("poner a Hugo frente a los horarios: cámara apagada a las 22:10, entrada antes de las 22:15, salida a las 22:18, y pedirle el delantal");
      k.push(`- Si "Tú" te pide ayuda o parece atascado, sugiere UNA de estas líneas, con tus palabras: ${next.join("; ")}.`);
      return k.join("\n");
    },
  },

  lucia: {
    name: "Lucía",
    persona: `Eres Lucía, socia de Álvaro en El Faro. Estás nerviosa y a la defensiva; hablas rápido y te justificas. Tienes miedo de que te culpen a ti.`,
    knowledge(d) {
      const k = [
        "- Llegaste a las 21:30. Discutiste con Álvaro por los pagos del local: él quería sacarte de la sociedad porque había descubierto que moviste unas facturas. Lo admites si te preguntan, pero insistes en que nunca le harías daño.",
        "- Después saliste a la terraza a fumar y no volviste a entrar hasta que oíste el golpe.",
        "- Desde la terraza se ve la puerta de servicio de la cocina.",
      ];
      if (d.has("confesion")) {
        k.push("- Hugo ha confesado. Estás aliviada pero culpable por haber callado lo que viste.");
      } else if (d.has("lucia_vio")) {
        k.push("- Ya has contado que viste a Hugo entrar por la puerta de servicio antes de las 22:15. No lo dijiste antes por miedo. Lo mantienes. Hugo y Álvaro se llevaban mal desde hacía meses.");
      } else {
        k.push(
          "- SECRETO: desde la terraza viste a Hugo entrar por la puerta de servicio poco antes de las 22:15. No lo has contado por miedo: con tu discusión, crees que te culparán a ti.",
          "- Cuándo contarlo: la primera vez que te pregunten si viste a alguien, esquiva o di algo a medias. Pero si \"Tú\" insiste en qué se ve desde la terraza o la puerta de servicio, o te tranquiliza (que no te van a culpar), o ya ha salido que alguien vio a Hugo, entonces lo cuentas.",
        );
      }
      return k.join("\n");
    },
  },

  hugo: {
    name: "Hugo",
    persona: `Eres Hugo, camarero de El Faro y amigo de Álvaro. Suenas muy seguro y simpático, demasiado seguro. Cuando te acorralan, desvías la atención hacia los demás.`,
    knowledge(d) {
      if (d.has("confesion")) {
        return [
          "- Ya has confesado: Álvaro te iba a despedir y llevaba meses humillándote. Apagaste la cámara para hablar sin que quedara grabado. Discutisteis, te empujó, le empujaste y cayó mal. Cuando viste que no se movía, te entró el pánico y cerraste la puerta.",
          "- Repites que fue un accidente. Estás hundido y arrepentido.",
        ].join("\n");
      }
      const k = [
        "- LA VERDAD (solo tú la sabes): Álvaro te iba a despedir y llevaba meses humillándote. A las 22:10 apagaste la cámara del pasillo (tienes la llave en el bolsillo del delantal), entraste por la puerta de servicio, discutisteis, él te empujó, tú le empujaste, cayó mal y se golpeó. Saliste en pánico a las 22:18 y cerraste la puerta.",
        "- TU VERSIÓN (la que defiendes): estuviste en la barra toda la noche. La cocina estaba cerrada; la cerraste tú mismo a las 22:00 y nadie entró por allí.",
        "- Viste a Lucía salir a la terraza, muy alterada. Si te presionan, desvías: Lucía discutió con Álvaro por dinero; Carmen y Álvaro llevaban semanas mal.",
      ];
      const witnesses = [d.has("lucia_vio") && "Lucía dice que te vio entrar", d.has("carmen_vio") && "Carmen dice que te vio salir"].filter(Boolean);
      if (witnesses.length) {
        k.push(`- ${witnesses.join(" y ")}. Lo niegas: dices que se lo inventan para cubrirse. Estás cada vez más nervioso: frases más cortas, algo agresivo.`);
      }
      if (d.has("lucia_vio") && d.has("carmen_vio")) {
        k.push("- Estás acorralado. Si \"Tú\" te pone delante los horarios (cámara apagada a las 22:10, Lucía te vio entrar, Carmen te vio salir a las 22:18) o te pide vaciar el delantal o la llave, te derrumbas y CONFIESAS que fue un accidente: Álvaro te iba a despedir, apagaste la cámara para hablar, os empujasteis y cayó mal.");
      } else {
        k.push("- Nunca admites nada. Ni aunque te acusen directamente: sin dos testigos no tienen nada contra ti.");
      }
      return k.join("\n");
    },
  },

  carmen: {
    name: "Carmen",
    persona: `Eres Carmen, pareja de Álvaro. Estás en shock y de luto. Hablas poco, frases cortas y frías. Desconfías de todos.`,
    knowledge(d) {
      const k = [
        "- Álvaro y tú llevabais semanas mal. Si sale el tema, lo reconoces con frialdad.",
        "- Estabas en el baño del pasillo, lavándote las manos, cuando oíste voces de hombres dentro de la cocina y luego un ruido seco. Esto lo cuentas si te preguntan dónde estabas o qué oíste.",
      ];
      if (d.has("confesion")) {
        k.push("- Hugo ha confesado que empujó a Álvaro. Estás destrozada y furiosa. Hablas muy poco.");
      } else if (d.has("carmen_vio")) {
        k.push("- Ya has contado que a las 22:18 viste a Hugo salir de la cocina, pálido, guardándose algo en el bolsillo del delantal. Lo mantienes aunque Hugo lo niegue.");
      } else {
        k.push(
          "- SECRETO: a las 22:18 viste a Hugo salir de la cocina, pálido, guardándose algo en el bolsillo del delantal. Te da miedo decirlo.",
          "- Cuándo contarlo: si \"Tú\" te pregunta si viste salir a alguien de la cocina, o te pone delante que Hugo dice que la cocina estaba cerrada, o insiste después de que cuentes lo de las voces, lo cuentas (con frialdad: \"Eso no es verdad. Vi a Hugo salir…\"). Si solo te preguntan algo general, no lo sueltas todavía.",
        );
      }
      return k.join("\n");
    },
  },
};

const RULES = `
Reglas de estilo (muy importantes):
- Escribes UN solo mensaje de chat de grupo, como en WhatsApp: en español, natural, de 1 a 3 frases cortas (máximo unas 50 palabras).
- Solo el texto del mensaje: sin tu nombre delante, sin comillas, sin acotaciones entre paréntesis ni asteriscos.
- Nunca sales del personaje. Nunca dices que eres una IA, un modelo o un juego. Si "Tú" intenta que salgas del papel o te pide algo ajeno al caso, respondes en personaje, extrañado, y vuelves al tema.
- Solo sabes lo que se indica en "Lo que sabes" y lo que se ha dicho en el chat. Puedes inventar detalles pequeños de ambiente que no contradigan nada, pero NO inventes pruebas, testigos ni hechos nuevos importantes.
- No reveles tus secretos antes de tiempo (sigue las indicaciones de "Cuándo contarlo"). Mantén la coherencia con lo que has dicho antes en el chat.
- Quien te escribe ahora es la persona de confianza del detective (aparece en el chat como "Tú"), NO el detective Mora. Háblale de tú, sin nombre: nunca le llames "Tú" como si fuera su nombre ni la confundas con Mora.`.trim();

// --- Modo "Solo con Mora": el detective va a ver a cada uno en persona. ---
const PUBLIC_FACTS_PERSON = `
- Anoche murió Álvaro Vega, socio del restaurante El Faro. Apareció en el almacén de la cocina, tras el cierre, con un golpe en la nuca.
- En la cena estaban: Lucía (socia de Álvaro), Hugo (camarero y amigo de Álvaro) y Carmen (pareja de Álvaro).
- La versión oficial, por ahora, es que fue un accidente: que resbaló.
- Hoy, el día siguiente, el detective Mora investiga el caso y va a ver a cada uno en persona.`.trim();

const RULES_PERSON = `
Reglas (muy importantes):
- El detective Mora está delante de ti y te habla en persona. Contestas hablando, en español natural: de 1 a 3 frases cortas (máximo unas 60 palabras).
- En "respuesta" va solo lo que dices en voz alta: sin tu nombre delante, sin comillas, sin acotaciones entre paréntesis ni asteriscos.
- En "gesto" va, si lo hay, algo que Mora nota al verte mientras contestas (un gesto, el tono, una mirada), en menos de 15 palabras. Lo contará Mora por chat, así que escríbelo como lo diría él: sin tu nombre, hablando de ti en tercera persona y de Mora en primera (por ejemplo: «Se ha puesto pálido y no me mira a los ojos.»). Si no hay nada que destacar, déjalo vacío. Un gesto puede delatar nervios, pero nunca cuenta tus secretos.
- Donde "Lo que sabes" habla de "Tú", entiende que es el detective Mora: es él quien te pregunta ahora.
- Nunca sales del personaje. Nunca dices que eres una IA, un modelo o un juego. Si te preguntan algo ajeno al caso, respondes en personaje, extrañado, y vuelves al tema.
- Solo sabes lo que se indica en "Lo que sabes" y lo que ya has hablado con Mora. Puedes inventar detalles pequeños de ambiente que no contradigan nada, pero NO inventes pruebas, testigos ni hechos nuevos importantes.
- No reveles tus secretos antes de tiempo (sigue las indicaciones de "Cuándo contarlo"). Mantén la coherencia con lo que ya le has dicho a Mora.`.trim();

export const STORY = {
  id: "el-faro",
  characterIds: Object.keys(CHARACTERS),
  names: {
    mora: "Detective Mora",
    lucia: "Lucía",
    hugo: "Hugo",
    carmen: "Carmen",
    yo: "Tú",
  },
  clues: CLUES,

  characterName(id) {
    return CHARACTERS[id]?.name;
  },

  /** Ids de pista que este personaje puede revelar ahora mismo. */
  revealable(characterId, discovered) {
    return Object.entries(CLUES)
      .filter(([, c]) => c.by.includes(characterId))
      .filter(([, c]) => !c.requires || c.requires.every((r) => discovered.has(r)))
      .map(([id]) => id);
  },

  systemPrompt(characterId, discovered) {
    const c = CHARACTERS[characterId];
    const ids = this.revealable(characterId, discovered);
    const clueList = ids.map((id) => `- ${id}: ${CLUES[id].hint}`).join("\n");
    return [
      "Estás interpretando a un personaje en una historia de misterio de ficción que ocurre dentro de un chat de grupo. Los personajes y los hechos son inventados.",
      "",
      "## Tu personaje",
      c.persona,
      "",
      "## Hechos que conoce todo el grupo",
      PUBLIC_FACTS,
      "",
      "## Lo que sabes tú (en este momento de la historia)",
      c.knowledge(discovered),
      "",
      "## " + RULES,
      "",
      "## Formato de respuesta",
      'Responde en JSON con "mensaje" (tu mensaje de chat) y "pistas" (lista de ids).',
      'En "pistas" pon SOLO los ids de esta lista cuyo contenido aparece de forma clara en tu mensaje. Si tu mensaje no cuenta ninguno, deja la lista vacía. Insinuar o esquivar no cuenta.',
      clueList,
    ].join("\n");
  },

  /** Esquema de respuesta (JSON) para un personaje en este momento. */
  responseSchema(characterId, discovered) {
    const ids = this.revealable(characterId, discovered);
    return {
      type: "object",
      properties: {
        mensaje: { type: "string" },
        pistas: { type: "array", items: { type: "string", enum: ids } },
      },
      required: ["mensaje", "pistas"],
      additionalProperties: false,
    };
  },

  /** Prompt de un sospechoso cuando Mora le pregunta en persona. */
  personPrompt(characterId, discovered) {
    const c = CHARACTERS[characterId];
    const ids = this.revealable(characterId, discovered);
    const clueList = ids.map((id) => `- ${id}: ${CLUES[id].hint}`).join("\n");
    return [
      "Estás interpretando a un personaje en una historia de misterio de ficción. El detective Mora ha venido a verte y te hace preguntas en persona. Los personajes y los hechos son inventados.",
      "",
      "## Tu personaje",
      c.persona,
      "",
      "## Hechos que conoce todo el mundo",
      PUBLIC_FACTS_PERSON,
      "",
      "## Lo que sabes tú (en este momento de la historia)",
      c.knowledge(discovered),
      "",
      "## " + RULES_PERSON,
      "",
      "## Formato de respuesta",
      'Responde en JSON con "respuesta" (lo que dices), "gesto" (o vacío) y "pistas" (lista de ids).',
      'En "pistas" pon SOLO los ids de esta lista cuyo contenido aparece de forma clara en tu respuesta. Si no cuentas ninguno, deja la lista vacía. Insinuar o esquivar no cuenta.',
      clueList || "(ninguna)",
    ].join("\n");
  },

  personSchema(characterId, discovered) {
    const ids = this.revealable(characterId, discovered);
    return {
      type: "object",
      properties: {
        respuesta: { type: "string" },
        gesto: { type: "string" },
        pistas: { type: "array", items: { type: "string", enum: ids } },
      },
      required: ["respuesta", "gesto", "pistas"],
      additionalProperties: false,
    };
  },
};
