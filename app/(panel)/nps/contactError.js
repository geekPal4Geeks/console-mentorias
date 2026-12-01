const ERRORS = {
  'ver-como': 'Estás viendo la app como mentor: sal de ese modo para guardar cambios.',
  guardar: 'No se pudo guardar el seguimiento. Inténtalo de nuevo.',
};

export const contactError = (code) => ERRORS[code] ?? ERRORS.guardar;
