import { useRef } from 'react';
import Modal from './Modal.jsx';

export default function ImportDialog({
  entries,
  busy,
  cancelling,
  cancelDisabled,
  error,
  progress,
  onCancel,
  onImport,
  onAddFiles,
  onChangeName,
  onRemove,
  onMinimize,
}) {
  const fileInput = useRef(null);

  function submit(event) {
    event.preventDefault();
    onImport(entries);
  }

  return (
    <Modal title="Importar contêineres" wide onClose={busy ? () => {} : onCancel}>
      <form onSubmit={submit}>
        <div className="import-dialog-toolbar">
          <p>{entries.length} planilha(s) selecionada(s)</p>
          <button className="btn ghost" type="button" onClick={onMinimize} disabled={!busy || cancelling}>
            Minimizar
          </button>
        </div>
        {busy && progress && (
          <div className="import-progress-details" role="status" aria-live="polite">
            <div className="import-progress-heading">
              <span>
                Contêiner {progress.containerIndex}/{progress.totalContainers}
              </span>
              <strong>{progress.percent}%</strong>
            </div>
            <progress
              className="import-progress-bar"
              max="100"
              value={progress.percent}
              aria-label="Progresso da importação de contêineres"
            />
            <p className="file-name">{progress.fileName}</p>
            <p className="import-progress">{progress.status}</p>
          </div>
        )}
        <div className="import-entry-list">
          {!entries.length && <p className="file-name">Adicione uma ou mais planilhas para continuar.</p>}
          {entries.map(entry => (
            <div className="import-entry" key={entry.id}>
              <div className="import-entry-heading">
                <span className="file-name" title={entry.file.name}>{entry.file.name}</span>
                {!busy && (
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Remover ${entry.file.name}`}
                    onClick={() => onRemove(entry.id)}
                  >
                    ×
                  </button>
                )}
              </div>
              <label className="field">
                Nome ou número do contêiner
                <input
                  autoComplete="off"
                  placeholder="Nome extraído do arquivo"
                  value={entry.name}
                  onChange={event => onChangeName(entry.id, event.target.value)}
                  required
                  disabled={busy}
                />
              </label>
            </div>
          ))}
        </div>
        <input
          ref={fileInput}
          className="visually-hidden"
          type="file"
          accept=".xlsx,.xls,.csv"
          multiple
          disabled={busy}
          onChange={event => {
            if (event.target.files?.length) onAddFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <button
          className="btn ghost import-add-files"
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy}
        >
          + Adicionar planilhas
        </button>
        {error && <p className="error-message" role="alert">{error}</p>}
        <div className="modal-actions">
          <button
            className="btn ghost"
            type="button"
            onClick={onCancel}
            disabled={cancelling || cancelDisabled}
          >
            {cancelling ? 'Cancelando…' : 'Cancelar'}
          </button>
          <button className="btn" type="submit" disabled={busy || entries.length === 0}>
            {cancelling ? 'Cancelando…' : busy ? 'Importando…' : `Importar ${entries.length} contêiner(es)`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
