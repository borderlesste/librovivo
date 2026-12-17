/**
 * Material ficticio de demostración. Estos textos los escribió el equipo para Libro Vivo;
 * no son obras de terceros. El doble de IA de demostración solo responde sobre ellos.
 */

export interface SampleParagraph {
  text: string;
  /** Traducción de demostración al español. */
  es?: string;
  /** Traducción de demostración al inglés. */
  en?: string;
}

export interface SampleQuestion {
  prompt: string;
  options: string[];
  correct: number;
  explanation: string;
  /** Índice del párrafo (dentro del capítulo) que respalda la pregunta. */
  paragraph: number;
}

export interface SampleChapter {
  title: SampleParagraph;
  paragraphs: SampleParagraph[];
  activity: SampleQuestion[];
}

export interface SampleBook {
  key: string;
  title: string;
  author: string;
  language: string;
  subjects: string[];
  kind: "fiction" | "manual";
  toc: "nav" | "ncx";
  cover: { bg: [number, number, number]; accent: [number, number, number] };
  demoNote: SampleParagraph;
  chapters: SampleChapter[];
}

export const ISLA: SampleBook = {
  key: "isla-faros",
  title: "La isla de los faros",
  author: "Autora ficticia de demostración",
  language: "en",
  subjects: ["Ficción"],
  kind: "fiction",
  toc: "nav",
  cover: { bg: [26, 107, 90], accent: [243, 183, 66] },
  demoNote: {
    text: "Fictional demo text written for Libro Vivo. Any resemblance to real places or people is coincidental.",
    es: "Texto ficticio de demostración escrito para Libro Vivo. Cualquier parecido con lugares o personas reales es casual.",
  },
  chapters: [
    {
      title: { text: "The Keeper's Daughter", es: "La hija del farero" },
      paragraphs: [
        {
          text: "Mara had lived on the island of Velas since she was born, in a stone house at the foot of the old lighthouse.",
          es: "Mara vivía en la isla de Velas desde que nació, en una casa de piedra al pie del viejo faro.",
        },
        {
          text: "Her father, Tomas, had been the keeper for 23 years. Every evening he climbed the 112 steps to light the lamp.",
          es: "Su padre, Tomás, había sido el farero durante 23 años. Cada tarde subía los 112 escalones para encender la lámpara.",
        },
        {
          text: "Mara liked to count the boats that came back to the harbour before dark. On calm days there were eleven; in winter, rarely more than four.",
          es: "A Mara le gustaba contar los barcos que volvían al puerto antes de anochecer. Los días de calma eran once; en invierno, rara vez más de cuatro.",
        },
        {
          text: "Her best friend was Ilan, the fisherman's son, who wanted to sail beyond the reef one day.",
          es: "Su mejor amigo era Ilan, el hijo del pescador, que algún día quería navegar más allá del arrecife.",
        },
        {
          text: "\u201cThe light is a promise,\u201d her father used to say. \u201cWhoever is at sea knows that someone is waiting.\u201d",
          es: "«La luz es una promesa», solía decir su padre. «Quien está en el mar sabe que alguien lo espera.»",
        },
      ],
      activity: [
        {
          prompt: "¿Cuántos escalones subía Tomás cada tarde?",
          options: ["112", "23", "11"],
          correct: 0,
          explanation: "El texto dice que cada tarde subía los 112 escalones para encender la lámpara.",
          paragraph: 1,
        },
        {
          prompt: "¿Qué quería hacer Ilan algún día?",
          options: ["Ser farero", "Navegar más allá del arrecife", "Mudarse a la ciudad"],
          correct: 1,
          explanation: "Ilan, el hijo del pescador, quería navegar más allá del arrecife.",
          paragraph: 3,
        },
      ],
    },
    {
      title: { text: "The Dark Lighthouse", es: "El faro apagado" },
      paragraphs: [
        {
          text: "One night in October, a storm broke the window of the lantern room and the lamp went out.",
          es: "Una noche de octubre, una tormenta rompió la ventana de la sala de la linterna y la lámpara se apagó.",
        },
        {
          text: "Tomas had a fever and could not get out of bed. From the window, Mara saw the lights of a boat struggling near the reef.",
          es: "Tomás tenía fiebre y no podía levantarse de la cama. Desde la ventana, Mara vio las luces de un barco que luchaba cerca del arrecife.",
        },
        {
          text: "Mara climbed the lighthouse to light it and guide the boat back to the harbour.",
          es: "Mara subió al faro para encenderlo y guiar al barco de vuelta al puerto.",
        },
        {
          text: "She covered the broken window with an old sail and lit the lamp with the matches her father kept in a tin box.",
          es: "Cubrió la ventana rota con una vela vieja y encendió la lámpara con los fósforos que su padre guardaba en una caja de lata.",
        },
        {
          text: "The beam swept across the water. Slowly, the boat turned away from the rocks.",
          es: "El haz recorrió el agua. Poco a poco, el barco se apartó de las rocas.",
        },
        { text: "It was Ilan's boat.", es: "Era el barco de Ilan." },
      ],
      activity: [
        {
          prompt: "¿Por qué encendió Mara el faro?",
          options: ["Para guiar al barco al puerto", "Para pedir ayuda al pueblo", "Para leer de noche"],
          correct: 0,
          explanation: "Mara subió al faro para encenderlo y guiar al barco de vuelta al puerto.",
          paragraph: 2,
        },
        {
          prompt: "¿Por qué no subió Tomás al faro esa noche?",
          options: ["Estaba de viaje", "Tenía fiebre", "Había perdido la llave"],
          correct: 1,
          explanation: "Tomás tenía fiebre y no podía levantarse de la cama.",
          paragraph: 1,
        },
        {
          prompt: "¿Con qué cubrió Mara la ventana rota?",
          options: ["Con una manta", "Con una vela vieja", "Con tablas"],
          correct: 1,
          explanation: "Cubrió la ventana rota con una vela vieja.",
          paragraph: 3,
        },
      ],
    },
    {
      title: { text: "The Second Lighthouse", es: "El segundo faro" },
      paragraphs: [
        {
          text: "In spring, the people of Velas met in the square. The old lighthouse could not watch the northern coast.",
          es: "En primavera, la gente de Velas se reunió en la plaza. El viejo faro no podía vigilar la costa norte.",
        },
        {
          text: "Mara proposed building a second lighthouse on Gull Point, where the currents were strongest.",
          es: "Mara propuso construir un segundo faro en la Punta de las Gaviotas, donde las corrientes eran más fuertes.",
        },
        {
          text: "It took them 14 months and 3,200 stones carried by boat.",
          es: "Les llevó 14 meses y 3.200 piedras transportadas en barco.",
        },
        {
          text: "Ilan carried the stones in his boat, and Tomas taught the children how to clean the lenses.",
          es: "Ilan transportó las piedras en su barco, y Tomás enseñó a los niños a limpiar las lentes.",
        },
        {
          text: "When the new light was lit for the first time, everyone on the island could see two beams crossing over the sea.",
          es: "Cuando la nueva luz se encendió por primera vez, toda la isla pudo ver dos haces cruzándose sobre el mar.",
        },
      ],
      activity: [
        {
          prompt: "¿Dónde propuso Mara construir el segundo faro?",
          options: ["En el puerto", "En la Punta de las Gaviotas", "En la plaza"],
          correct: 1,
          explanation: "Propuso construirlo en la Punta de las Gaviotas, donde las corrientes eran más fuertes.",
          paragraph: 1,
        },
        {
          prompt: "¿Cuánto tiempo tardaron en construirlo?",
          options: ["14 meses", "23 años", "3 semanas"],
          correct: 0,
          explanation: "Les llevó 14 meses y 3.200 piedras.",
          paragraph: 2,
        },
      ],
    },
    {
      title: { text: "Two Lights", es: "Dos luces" },
      paragraphs: [
        { text: "Years later, Mara became the keeper of the second lighthouse.", es: "Años después, Mara se convirtió en la farera del segundo faro." },
        {
          text: "Ilan finally sailed beyond the reef, and every time he returned he looked for the two lights.",
          es: "Ilan por fin navegó más allá del arrecife, y cada vez que volvía buscaba las dos luces.",
        },
        {
          text: "Mara kept her father's tin box on a shelf, next to a notebook where she wrote the name of every boat that came home.",
          es: "Mara guardaba la caja de lata de su padre en un estante, junto a un cuaderno donde anotaba el nombre de cada barco que volvía a casa.",
        },
        { text: "The last line of the notebook said: \u201cThe light is a promise.\u201d", es: "La última línea del cuaderno decía: «La luz es una promesa.»" },
      ],
      activity: [
        {
          prompt: "¿Qué guardaba Mara junto al cuaderno?",
          options: ["La caja de lata de su padre", "Una vela vieja", "Las llaves del puerto"],
          correct: 0,
          explanation: "Guardaba la caja de lata de su padre en un estante, junto al cuaderno.",
          paragraph: 2,
        },
      ],
    },
  ],
};

export const HUERTO: SampleBook = {
  key: "primer-huerto",
  title: "Tu primer huerto",
  author: "Autor ficticio de demostración",
  language: "pt-BR",
  subjects: ["Jardinagem"],
  kind: "manual",
  toc: "ncx",
  cover: { bg: [48, 89, 69], accent: [221, 236, 226] },
  demoNote: {
    text: "Texto fictício de demonstração escrito para o Libro Vivo. Consulte fontes especializadas antes de plantar.",
    es: "Texto ficticio de demostración escrito para Libro Vivo. Consulta fuentes especializadas antes de plantar.",
  },
  chapters: [
    {
      title: { text: "Escolhendo o lugar", es: "Elegir el lugar" },
      paragraphs: [
        { text: "Uma horta precisa de pelo menos 6 horas de sol direto por dia.", es: "Un huerto necesita al menos 6 horas de sol directo al día." },
        {
          text: "Escolha um lugar perto de uma torneira: você vai regar com frequência.",
          es: "Elige un lugar cerca de un grifo: vas a regar con frecuencia.",
        },
        {
          text: "Se você mora em apartamento, uma varanda com vasos de 30 cm de profundidade é suficiente para começar.",
          es: "Si vives en un apartamento, un balcón con macetas de 30 cm de profundidad basta para empezar.",
        },
      ],
      activity: [
        {
          prompt: "¿Cuántas horas de sol directo necesita un huerto al día?",
          options: ["Al menos 6", "Al menos 2", "Exactamente 12"],
          correct: 0,
          explanation: "El manual indica al menos 6 horas de sol directo por día.",
          paragraph: 0,
        },
        {
          prompt: "¿Qué profundidad deben tener las macetas en un balcón?",
          options: ["10 cm", "30 cm", "1 m"],
          correct: 1,
          explanation: "Macetas de 30 cm de profundidad bastan para empezar.",
          paragraph: 2,
        },
      ],
    },
    {
      title: { text: "Preparando a terra", es: "Preparar la tierra" },
      paragraphs: [
        { text: "Retire as pedras e as raízes do canteiro.", es: "Quita las piedras y las raíces del bancal." },
        { text: "Misture 1 parte de composto para cada 3 partes de terra.", es: "Mezcla 1 parte de compost por cada 3 partes de tierra." },
        {
          text: "Afofe a terra até 20 cm de profundidade para que as raízes cresçam com facilidade.",
          es: "Afloja la tierra hasta 20 cm de profundidad para que las raíces crezcan con facilidad.",
        },
      ],
      activity: [
        {
          prompt: "¿En qué proporción se mezcla el compost con la tierra?",
          options: ["1 de compost por 3 de tierra", "Mitad y mitad", "3 de compost por 1 de tierra"],
          correct: 0,
          explanation: "Se mezcla 1 parte de compost por cada 3 partes de tierra.",
          paragraph: 1,
        },
      ],
    },
    {
      title: { text: "Semeando", es: "Sembrar" },
      paragraphs: [
        {
          text: "Comece com plantas fáceis: alface, rúcula, rabanete e cebolinha.",
          es: "Empieza con plantas fáciles: lechuga, rúcula, rábano y cebollino.",
        },
        {
          text: "Faça sulcos de 1 cm e deixe 10 cm entre as sementes de rabanete.",
          es: "Haz surcos de 1 cm y deja 10 cm entre las semillas de rábano.",
        },
        { text: "O rabanete fica pronto para colher em cerca de 30 dias.", es: "El rábano está listo para cosechar en unos 30 días." },
      ],
      activity: [
        {
          prompt: "¿En cuánto tiempo se cosecha el rábano?",
          options: ["Unos 30 días", "Un año", "Una semana"],
          correct: 0,
          explanation: "El rábano está listo para cosechar en unos 30 días.",
          paragraph: 2,
        },
      ],
    },
    {
      title: { text: "Regando e cuidando", es: "Regar y cuidar" },
      paragraphs: [
        {
          text: "Regue no início da manhã ou no fim da tarde, nunca sob o sol forte do meio-dia.",
          es: "Riega a primera hora de la mañana o al final de la tarde, nunca bajo el sol fuerte del mediodía.",
        },
        { text: "Coloque palha sobre a terra para manter a umidade.", es: "Pon paja sobre la tierra para mantener la humedad." },
        {
          text: "Observe as folhas toda semana: manchas ou furos podem indicar pragas.",
          es: "Observa las hojas cada semana: manchas o agujeros pueden indicar plagas.",
        },
      ],
      activity: [
        {
          prompt: "¿Cuándo conviene regar?",
          options: ["Al mediodía", "Temprano por la mañana o al final de la tarde", "Solo de noche"],
          correct: 1,
          explanation: "Se recomienda regar a primera hora o al final de la tarde, nunca bajo el sol del mediodía.",
          paragraph: 0,
        },
      ],
    },
  ],
};

export const SAMPLES: Record<string, SampleBook> = { [ISLA.key]: ISLA, [HUERTO.key]: HUERTO };

export interface SampleBlock {
  anchor: string;
  kind: "h" | "p";
  text: string;
  es?: string;
  en?: string;
}

/** Bloques con las mismas anclas que produce el importador (c{capítulo}-p{orden}). */
export function sampleBlocks(book: SampleBook): SampleBlock[][] {
  return book.chapters.map((ch, ci) => {
    const blocks: SampleBlock[] = [{ anchor: `c${ci}-p0`, kind: "h", text: ch.title.text, es: ch.title.es, en: ch.title.en }];
    const paras = ci === 0 ? [book.demoNote, ...ch.paragraphs] : ch.paragraphs;
    paras.forEach((p, i) => blocks.push({ anchor: `c${ci}-p${i + 1}`, kind: "p", text: p.text, es: p.es, en: p.en }));
    return blocks;
  });
}

/** Ancla del párrafo n (índice dentro de chapter.paragraphs). */
export function paragraphAnchor(chapterIdx: number, paragraph: number): string {
  return `c${chapterIdx}-p${paragraph + (chapterIdx === 0 ? 2 : 1)}`;
}
