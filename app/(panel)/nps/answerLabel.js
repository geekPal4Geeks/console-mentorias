export const KIND_LABEL = { mentor: 'Mentor o TA', cohort: 'Cohorte', academy: 'Academia', platform: 'Plataforma', other: 'Otra pregunta' };

/** De qué trata una respuesta: "Sobre Marta", "Cohorte", "Plataforma"… */
export const answerLabel = (answer) => (answer.kind === 'mentor' ? `Sobre ${answer.mentor_name ?? 'el mentor'}` : KIND_LABEL[answer.kind] ?? answer.kind);
