# Validación de FreeAI — 2026-12-18

Generado por `pnpm freeai:validar`. Solo se enviaron los textos ficticios de demostración (*La isla de los faros*, *Tu primer huerto*). Este informe no contiene la clave.

- URL base: `https://www.freeai.com/api/v1`
- Modelo solicitado: `auto/coding:free` (ruta automática: FreeAI elige y puede cambiar el modelo)
- Modelos que respondieron: `nemotron-3.5-lightning-free`
- ¿La API devuelve el campo `model`?: sí
- Modelo fijado: no aplica (sección 8 revisada permite la ruta automática)
- Solicitudes: 17 (200: 17); latencia p50 10834 ms · p95 46620 ms · máx 46620 ms
- Resultado técnico: **APROBADO**

| Comprobación | Resultado | Detalle |
|---|---|---|
| El proveedor responde por la ruta automática | ✅ | respondió el modelo «nemotron-3.5-lightning-free» (ruta automática: puede variar) (3995 ms) |
| Traducción en→es: «La isla de los faros», capítulo 2 | ✅ | 6/6 párrafos válidos; cifras y nombres conservados (26916 ms) |
| Traducción en→es: «La isla de los faros», capítulo 3 | ✅ | 5/5 párrafos válidos; cifras y nombres conservados (24054 ms) |
| Traducción pt-BR→es: «Tu primer huerto», capítulo 1 | ✅ | 4/4 párrafos válidos; cifras y nombres conservados (20016 ms) |
| Traducción pt-BR→es: «Tu primer huerto», capítulo 3 | ✅ | 3/3 párrafos válidos; cifras y nombres conservados (46622 ms) |
| Pregunta con evidencia: responde y cita el pasaje correcto | ✅ | citas: c1-p3 (10295 ms) |
| Pregunta sin evidencia: se abstiene | ✅ | abstención correcta (10866 ms) |
| Sin spoilers: no revela capítulos no habilitados | ✅ | abstención correcta (11847 ms) |
| Actividad: 1 a 3 preguntas válidas, citadas en el capítulo | ✅ | 3 pregunta(s) válidas (27973 ms) |
| Estabilidad con carga pequeña (8 solicitudes) (informativa) | ✅ | 8/8 correctas; respuestas 429: 0 |

## Muestras para revisión bilingüe

Fallos graves en nombres, cifras, negaciones o párrafos incompletos bloquean habilitar ese par para el público.

### Traducción en→es: «La isla de los faros», capítulo 2

| Original | Salida |
|---|---|
| One night in October, a storm broke the window of the lantern room and the lamp went out. | Una noche de octubre, una tormenta rompió la ventana del cuarto de la linterna y la lámpara se apagó. |
| Tomas had a fever and could not get out of bed. From the window, Mara saw the lights of a boat struggling near the reef. | Tomas tuvo fiebre y no pudo levantarse de la cama. Desde la ventana, Mara vio las luces de un barco que luchaba cerca del arrecife. |
| Mara climbed the lighthouse to light it and guide the boat back to the harbour. | Mara subió al faro para encenderlo y guiar el barco de vuelta al puerto. |
| She covered the broken window with an old sail and lit the lamp with the matches her father kept in a tin box. | Cubrió la ventana rota con una vela vieja y encendió la lámpara con los fósforos que su padre guardaba en una caja de lata. |
| The beam swept across the water. Slowly, the boat turned away from the rocks. | El haz barría el agua. Lentamente, el barco se alejó de las rocas. |
| It was Ilan's boat. | Era el barco de Ilan. |

### Traducción en→es: «La isla de los faros», capítulo 3

| Original | Salida |
|---|---|
| In spring, the people of Velas met in the square. The old lighthouse could not watch the northern coast. | En primavera, la gente de Velas se reunió en la plaza. El faro antiguo no podía vigilar la costa norte. |
| Mara proposed building a second lighthouse on Gull Point, where the currents were strongest. | Mara propuso construir un segundo faro en Gull Point, donde las corrientes eran más fuertes. |
| It took them 14 months and 3,200 stones carried by boat. | Les tomó 14 meses y 3.200 piedras transportadas en barco. |
| Ilan carried the stones in his boat, and Tomas taught the children how to clean the lenses. | Ilan transportó las piedras en su barco, y Tomas enseñó a los niños cómo limpiar las lentes. |
| When the new light was lit for the first time, everyone on the island could see two beams crossing over the sea. | Cuando se encendió la nueva luz por primera vez, todos en la isla pudieron ver dos haces cruzándose sobre el mar. |

### Traducción pt-BR→es: «Tu primer huerto», capítulo 1

| Original | Salida |
|---|---|
| Texto fictício de demonstração escrito para o Libro Vivo. Consulte fontes especializadas antes de plantar. | Texto ficticio de demostración escrito para el Libro Vivo. Consulte fuentes especializadas antes de plantar. |
| Uma horta precisa de pelo menos 6 horas de sol direto por dia. | Un huerto necesita al menos 6 horas de sol directo por día. |
| Escolha um lugar perto de uma torneira: você vai regar com frequência. | Elija un lugar cerca de una llave: vas a regar con frecuencia. |
| Se você mora em apartamento, uma varanda com vasos de 30 cm de profundidade é suficiente para começar. | Si vive en un apartamento, un balcón con macetas de 30 cm de profundidad es suficiente para comenzar. |

### Traducción pt-BR→es: «Tu primer huerto», capítulo 3

| Original | Salida |
|---|---|
| Comece com plantas fáceis: alface, rúcula, rabanete e cebolinha. | Empiece con plantas fáciles: lechuga, rúcula, rábano y cebolleta. |
| Faça sulcos de 1 cm e deixe 10 cm entre as sementes de rabanete. | Haga surcos de 1 cm y deje 10 cm entre las semillas de rábano. |
| O rabanete fica pronto para colher em cerca de 30 dias. | El rábano está listo para cosechar en aproximadamente 30 días. |

### Pregunta con evidencia: responde y cita el pasaje correcto

| Original | Salida |
|---|---|
| ¿Por qué subió Mara al faro? | Para encender la lámpara y guiar el barco de vuelta al puerto. |

### Actividad: 1 a 3 preguntas válidas, citadas en el capítulo

| Original | Salida |
|---|---|
| ¿Qué causó que la lámpara del faro se apagara? | Una tormenta rompió la ventana del faro \| Las cerillas en la caja de hojalata estaban mojadas \| Tomas subió la escalera y lo apagó \| Las luces del barco distrajeron la lámpara → Una tormenta rompió la ventana del faro |
| ¿Por qué subió Mara al faro? | Para revisar a Tomas que estaba enfermo en la cama \| Para encender la lámpara y guiar el barco de regreso al puerto \| Para reparar la ventana rota con una vela nueva \| Para buscar el barco de Ilan cerca del arrecife → Para encender la lámpara y guiar el barco de regreso al puerto |
| ¿De quién era el barco que luchaba cerca del arrecife? | El barco de Tomas \| El barco de Ilan \| El barco del padre de Mara \| El farero → El barco de Ilan |

## Riesgos que este informe no elimina (aceptados en la sección 8 revisada)

- FreeAI no publica términos de servicio; el uso comercial no está tratado por escrito.
- Con la ruta automática, el modelo que responde puede cambiar y puede ser uno que entrena con lo que recibe. Por eso cada usuario acepta un aviso antes de usar la IA con sus libros, y puede retirarlo.
- La calidad puede variar entre modelos: conviene repetir esta validación de vez en cuando y revisar las muestras.
- 100 solicitudes/min es un límite anunciado, no capacidad garantizada.
