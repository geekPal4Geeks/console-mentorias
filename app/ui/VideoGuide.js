// Video de ayuda con sus subtítulos ya incluidos en la imagen. Solo descarga el archivo cuando se pulsa reproducir.
export const VIDEOS = {
  demo: { src: '/videos/demo-panel.mp4', poster: '/videos/demo-panel.jpg', title: 'Bienvenida al Panel de seguimiento', length: '4 min' },
  enlace: { src: '/videos/enlace-propio.mp4', poster: '/videos/enlace-propio.jpg', title: 'Cómo pedir tu enlace de reservas propio', length: '1 min' },
};

export default function VideoGuide({ video, description }) {
  const v = VIDEOS[video];
  return (
    <figure className="video-guide">
      <video controls preload="none" poster={v.poster} playsInline aria-label={v.title}>
        <source src={v.src} type="video/mp4" />
        Tu navegador no puede reproducir el video. <a className="link" href={v.src}>Descárgalo aquí</a>.
      </video>
      <figcaption>
        <strong>{v.title}</strong> <span className="text-muted">· {v.length}</span>
        {description && <span className="cell-hint">{description}</span>}
      </figcaption>
    </figure>
  );
}
