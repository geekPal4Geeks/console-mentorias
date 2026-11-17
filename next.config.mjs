/** @type {import('next').NextConfig} */
const nextConfig = {
  // Para Docker: arma una carpeta .next/standalone con solo lo necesario para correr (ver Dockerfile).
  // En Vercel no cambia nada.
  output: 'standalone',
  experimental: {
    // Al volver a una página visitada hace menos de 30 s (por ejemplo, de una cohorte al listado), se muestra
    // la que ya está en el navegador en vez de pedirla de nuevo. Después de guardar algo, Next la vuelve a pedir.
    staleTimes: { dynamic: 30 },
    // Comentarios con imágenes (el límite por defecto de las acciones es 1 MB; Vercel acepta hasta 4,5 MB).
    serverActions: { bodySizeLimit: '4.5mb' },
  },
};

export default nextConfig;
