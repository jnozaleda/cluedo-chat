// Configuración pública de la web. Aquí NO va ningún secreto: lo que pongas
// aquí lo puede ver cualquiera que abra la página.
window.CLUEDO_CONFIG = {
  // Enlace del Worker de Cloudflare (ver worker/README.md), terminado en /api/chat.
  // Ejemplo: "https://cluedo-chat-proxy.tu-subdominio.workers.dev/api/chat"
  // Si lo dejas vacío, cada jugador puede pegarlo en el botón "IA" de la web.
  aiEndpoint: "https://cluedo-chat-proxy.tempcheck-app.workers.dev/api/chat",

  // Correo al que va el chat cuando el jugador pulsa "Enviar por correo".
  // Si lo dejas vacío, el jugador elige a quién se lo manda.
  // Ojo: lo que pongas aquí será visible para cualquiera.
  exportEmail: ""
};
