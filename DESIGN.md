# Diseño: estilo Marketing Hub

La interfaz sigue el estilo del Marketing Hub de 4Geeks, no el de console-geekpal.
Los valores de color de abajo son aproximados, tomados de capturas. Cuando tengamos el código
del Marketing Hub, se reemplazan por sus tokens reales y este archivo pasa a apuntar ahí.

## Temas

Claro y oscuro, con selector manual (no solo `prefers-color-scheme`). Mismos componentes en los dos.

| Token | Claro | Oscuro |
|---|---|---|
| `--background` | #f5f7fb | #0e1424 |
| `--surface` (tarjetas, sidebar) | #ffffff | #131b2e |
| `--border` | #e3e8f0 | #232c42 |
| `--foreground` | #0b1020 | #f2f5fa |
| `--muted-foreground` | #6b7385 | #98a2b8 |
| `--primary` (acción, título, activo) | #2f5fe0 (antes #4a7dff, cambiado por contraste) | #5a88ff |
| `--primary-soft` (fondo de activo) | #e8efff | #1b2a52 |
| `--accent` (amarillo de marca) | #f2bf3a | #f2bf3a |
| `--danger` / `--danger-soft` | #d9534f / #fbe9e8 | #e2685f / #3a1d22 |
| `--success` | #2f9e5b | #3fb36d |

Tipografía: Inter (texto y números), en `next/font`. Títulos en negrita; números de KPI grandes y en negrita.

## Patrones

- **Sidebar** con logo 4Geeks + nombre del producto en mayúsculas y un punto amarillo. Grupos numerados: badge amarillo con número (`01`) + etiqueta en mayúsculas espaciadas. Ítem activo con fondo `--primary-soft` y texto `--primary`. Abajo: Ajustes, Cerrar sesión, Contraer menú.
- **Encabezado de página**: badge amarillo con número + sección en mayúsculas azul (`01 PIPELINE`), título grande en azul, negrita cursiva y con punto final (`Resumen.`), subtítulo gris de una línea. A la derecha: "Actualizado HH:MM" con punto azul y botones con borde.
- **Barra de filtros** dentro de una tarjeta: selector segmentado tipo píldora (Todas / USA / España / LATAM), chips con ícono + "Etiqueta: Valor" + flecha, el filtro de fecha resaltado con borde azul, buscador a la derecha.
- **Tarjetas KPI** en fila: etiqueta con punto de color, número grande, variación en pastilla (▲▼ + %) y texto gris "vs periodo anterior". La KPI principal con fondo `--primary-soft`; la de alerta con fondo `--danger-soft` y barra de progreso roja.
- **Bloques de comparación** con borde superior de color (azul, verde, amarillo), título en mayúsculas grises y número grande.
- **Gráficos** de barras apiladas con colores apagados, eje gris claro, selector Auto / Día / Semana / Mes en píldora.
- **Login**: tarjeta centrada con logo, badge amarillo del producto, título, subtítulo, campos con radio grande, botón azul de ancho completo en píldora y pie azul con "4Geeks · AI-First" y selector EN / ES.

## Radios y espacios

- Tarjetas: radio ~16 px; chips y botones: píldora completa; campos: ~12 px.
- Mucho aire: 24–32 px de padding en tarjetas.

## Reglas

- Nada de hexadecimales sueltos ni `style={{...}}` en componentes: solo variables y clases de `app/globals.css`.
- El color nunca es la única señal: los estados llevan texto o ícono.
