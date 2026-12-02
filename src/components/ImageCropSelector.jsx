import { useEffect, useRef, useState } from 'react';

const MAX_IMAGE_UPSCALE = 2;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export default function ImageCropSelector({ src, alt, onCrop }) {
  const stageRef = useRef(null);
  const frameRef = useRef(null);
  const imageRef = useRef(null);
  const dragStartRef = useRef(null);
  const frameSizeRef = useRef(null);
  const [frameSize, setFrameSize] = useState(null);
  const [selection, setSelection] = useState(null);
  const [error, setError] = useState('');

  function fitImageFrame() {
    const image = imageRef.current;
    const stage = stageRef.current;
    if (!image || !stage || !image.naturalWidth || !image.naturalHeight) return;

    const scale = Math.min(
      stage.clientWidth / image.naturalWidth,
      stage.clientHeight / image.naturalHeight,
      MAX_IMAGE_UPSCALE
    );
    const nextSize = {
      width: Math.round(image.naturalWidth * scale),
      height: Math.round(image.naturalHeight * scale),
    };
    const previousSize = frameSizeRef.current;
    if (previousSize
      && (previousSize.width !== nextSize.width || previousSize.height !== nextSize.height)) {
      setSelection(null);
      onCrop(null);
    }
    frameSizeRef.current = nextSize;
    setFrameSize(current => current
      && current.width === nextSize.width
      && current.height === nextSize.height
      ? current
      : nextSize);
  }

  function handleImageLoad() {
    fitImageFrame();
    setError('');
    onCrop(null);
  }

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const observer = new ResizeObserver(fitImageFrame);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  function getPoint(event) {
    const frame = frameRef.current;
    if (!frame) return null;
    const bounds = frame.getBoundingClientRect();
    return {
      x: clamp(event.clientX - bounds.left, 0, bounds.width),
      y: clamp(event.clientY - bounds.top, 0, bounds.height),
    };
  }

  function updateSelection(point, start) {
    setSelection({
      left: Math.min(start.x, point.x),
      top: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    });
  }

  function handlePointerDown(event) {
    if (event.button !== 0) return;
    const point = getPoint(event);
    if (!point) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
    }
    dragStartRef.current = point;
    setSelection({ left: point.x, top: point.y, width: 0, height: 0 });
    setError('');
    onCrop(null);
  }

  function handlePointerMove(event) {
    if (!dragStartRef.current) return;
    const point = getPoint(event);
    if (point) updateSelection(point, dragStartRef.current);
  }

  async function handlePointerUp(event) {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start) return;
    const point = getPoint(event);
    if (!point) return;

    const crop = {
      left: Math.min(start.x, point.x),
      top: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    };
    setSelection(crop);
    if (crop.width < 24 || crop.height < 24) {
      setSelection(null);
      setError('Arraste uma área maior, incluindo o produto.');
      onCrop(null);
      return;
    }

    const image = imageRef.current;
    const frame = frameRef.current;
    if (!image || !frame) return;

    const scaleX = image.naturalWidth / frame.clientWidth;
    const scaleY = image.naturalHeight / frame.clientHeight;
    const sourceX = Math.round(crop.left * scaleX);
    const sourceY = Math.round(crop.top * scaleY);
    const sourceWidth = Math.min(image.naturalWidth - sourceX, Math.round(crop.width * scaleX));
    const sourceHeight = Math.min(image.naturalHeight - sourceY, Math.round(crop.height * scaleY));
    const canvas = document.createElement('canvas');
    canvas.width = sourceWidth;
    canvas.height = sourceHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setSelection(null);
      setError('Não consegui preparar o recorte desta imagem.');
      onCrop(null);
      return;
    }

    try {
      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        sourceWidth,
        sourceHeight,
      );
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          result => result ? resolve(result) : reject(new Error('Não consegui exportar o recorte.')),
          'image/jpeg',
          0.92,
        );
      });
      setError('');
      onCrop(blob);
    } catch (cropError) {
      setSelection(null);
      setError(cropError.message || 'Não consegui preparar o recorte desta imagem.');
      onCrop(null);
    }
  }

  return (
    <div className="image-crop-selector">
      <div className="image-crop-stage" ref={stageRef}>
        <img
          ref={imageRef}
          className="image-crop-source"
          src={src}
          alt={alt}
          crossOrigin="anonymous"
          draggable="false"
          style={frameSize ? { width: frameSize.width, height: frameSize.height } : undefined}
          onLoad={handleImageLoad}
          onError={() => setError('Não consegui carregar esta imagem.')}
        />
        {frameSize && (
          <div
            className="image-crop-frame"
            ref={frameRef}
            style={{ width: frameSize.width, height: frameSize.height }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            {selection && selection.width > 0 && selection.height > 0 && (
              <span
                className="image-crop-selection"
                style={{
                  left: selection.left,
                  top: selection.top,
                  width: selection.width,
                  height: selection.height,
                }}
              />
            )}
          </div>
        )}
      </div>
      <small className="image-crop-instructions">
        Arraste uma caixa em volta do produto. Arraste novamente para refazer o recorte.
      </small>
      {error && <small className="image-crop-error" role="alert">{error}</small>}
    </div>
  );
}
