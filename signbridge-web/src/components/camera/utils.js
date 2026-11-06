// ============================================================
// Funciones de dibujo de landmarks sobre el canvas de cámara
// Extraídas de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================

/**
 * Desempaqueta landmarks desde un Float32Array de features.
 * @param {Float32Array} features - Vector plano de coordenadas.
 * @param {number} offset - Índice de inicio dentro del vector.
 * @param {number} count - Número de puntos (cada uno: x, y, z).
 * @returns {Array<{x: number, y: number, z: number}>}
 */
export const unpackLandmarks = (features, offset, count) =>
  Array.from({ length: count }, (_, index) => {
    const pointOffset = offset + index * 3;
    return {
      x: features[pointOffset] || 0,
      y: features[pointOffset + 1] || 0,
      z: features[pointOffset + 2] || 0,
    };
  });

/**
 * Dibuja conexiones (líneas) entre landmarks sobre un contexto canvas 2D.
 * @param {CanvasRenderingContext2D} context
 * @param {Array<{x: number, y: number}>} points
 * @param {Array<{start: number, end: number}>} connections
 * @param {number} width - Ancho del canvas.
 * @param {number} height - Alto del canvas.
 * @param {string} color - Color CSS de las líneas.
 * @param {number} [lineWidth=2]
 */
export const drawConnections = (context, points, connections, width, height, color, lineWidth = 2) => {
  if (!points?.length) return;
  context.strokeStyle = color;
  context.lineWidth = lineWidth;
  context.beginPath();
  for (const connection of connections) {
    const start = points[connection.start];
    const end = points[connection.end];
    if (!start || !end) continue;
    context.moveTo(start.x * width, start.y * height);
    context.lineTo(end.x * width, end.y * height);
  }
  context.stroke();
};

/**
 * Dibuja puntos (landmarks) sobre un contexto canvas 2D.
 * @param {CanvasRenderingContext2D} context
 * @param {Array<{x: number, y: number}>} points
 * @param {number} width - Ancho del canvas.
 * @param {number} height - Alto del canvas.
 * @param {string} color - Color CSS de los puntos.
 * @param {number} [radius=2]
 */
export const drawPoints = (context, points, width, height, color, radius = 2) => {
  context.fillStyle = color;
  for (const point of points || []) {
    context.beginPath();
    context.arc(point.x * width, point.y * height, radius, 0, Math.PI * 2);
    context.fill();
  }
};

