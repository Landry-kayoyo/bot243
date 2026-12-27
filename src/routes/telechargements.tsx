import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, useEffect } from 'react';
import { Download, Trash2, ArrowUpRight } from 'lucide-react';
import { useApp } from '@/components/catalogue-state';
import { SearchBar, Button, ListItem, ConfirmDialog, EmptyState, dateText } from '@/components/catalogue-ui';
import { metadata, fileSize } from '@/lib/github';

export const Route = createFileRoute('/telechargements')({
  validateSearch: (s: Record<string, unknown>): { q?: string | undefined } =>
    typeof s['q'] === 'string' && s['q'] ? { q: s['q'] } : {},
  head: () => metadata('Téléchargements', 'Historique local des téléchargements.'),
  component: Downloads,
});

function Downloads() {
  const { history, removeDownload, clearHistory, launch } = useApp();
  const s = Route.useSearch();
  const navigate = Route.useNavigate();
  const [input, setInput] = useState(s.q ?? '');
  useEffect(() => setInput(s.q ?? ''), [s.q]);
  const [clear, setClear] = useState(false);
  const [retry, setRetry] = useState<(typeof history)[number] | null>(null);

  const items = history.filter(
    (h) => !s.q || `${h.project} ${h.filename} ${h.version}`.toLowerCase().includes(s.q.toLowerCase()),
  );

  return (
    <>
      <div className="page-title-clean">
        <h1>Téléchargements</h1>
        {history.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            className="pc-icon-btn"
            aria-label="Vider l’historique"
            title="Vider l’historique"
            onClick={() => setClear(true)}
          >
            <Trash2 size={16} />
          </Button>
        )}
      </div>

      <section className="home-search" aria-label="Rechercher un téléchargement">
        <SearchBar
          value={input}
          onChange={setInput}
          onSubmit={(val) =>
            void navigate({
              to: '/telechargements',
              search: { q: (val ?? input).trim() || undefined },
            })
          }
          placeholder="Rechercher un téléchargement…"
        />
      </section>

      {items.length > 0 && (
        <>
          <div className="toolbar-v3-top" style={{ marginBottom: '12px' }}>
            <h2 className="toolbar-v3-title">
              {items.length} {items.length > 1 ? 'fichiers' : 'fichier'}
            </h2>
          </div>

          <div className="download-history dl-mobile-cards">
            {items.map((h) => {
              const [owner = '', repo = ''] = h.project.split('/');
              return (
                <ListItem key={h.id}>
                  <div className="history-text">
                    <Link
                      to="/projet/$proprietaire/$depot"
                      params={{ proprietaire: owner, depot: repo }}
                      className="dl-clamp-2"
                    >
                      {h.project}
                      <ArrowUpRight size={13} />
                    </Link>
                    <strong className="dl-clamp-2">{h.filename}</strong>
                    <span>
                      {h.version} · {fileSize(h.size)} · {dateText(h.date)}
                    </span>
                  </div>
                  <div className="history-actions">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="pc-icon-btn"
                      aria-label={`Retélécharger ${h.filename}`}
                      onClick={() => setRetry(h)}
                    >
                      <Download size={15} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="pc-icon-btn"
                      aria-label={`Retirer ${h.filename}`}
                      onClick={() => removeDownload(h.id)}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                </ListItem>
              );
            })}
          </div>

          <div className="dl-table-wrap">
            <table className="dl-table" aria-label="Historique des téléchargements">
              <thead>
                <tr>
                  <th>Projet</th>
                  <th>Fichier</th>
                  <th>Version</th>
                  <th>Taille</th>
                  <th>Date</th>
                  <th aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((h) => {
                  const [owner = '', repo = ''] = h.project.split('/');
                  return (
                    <tr key={h.id}>
                      <td>
                        <Link
                          to="/projet/$proprietaire/$depot"
                          params={{ proprietaire: owner, depot: repo }}
                          className="dl-table-link dl-clamp-2"
                        >
                          {h.project}
                          <ArrowUpRight size={13} />
                        </Link>
                      </td>
                      <td>
                        <span className="dl-table-file dl-clamp-2">{h.filename}</span>
                      </td>
                      <td>{h.version}</td>
                      <td>{fileSize(h.size)}</td>
                      <td>{dateText(h.date)}</td>
                      <td>
                        <div className="dl-table-actions">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="pc-icon-btn"
                            aria-label={`Retélécharger ${h.filename}`}
                            onClick={() => setRetry(h)}
                          >
                            <Download size={15} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="pc-icon-btn"
                            aria-label={`Retirer ${h.filename}`}
                            onClick={() => removeDownload(h.id)}
                          >
                            <Trash2 size={15} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {!items.length && (
        <EmptyState
          title="Aucun téléchargement"
          action={
            <Button asChild className="btn-solid">
              <Link to="/explorer">Explorer</Link>
            </Button>
          }
        >
          {history.length ? 'Aucun résultat pour cette recherche.' : 'Vos archives lancées apparaîtront ici.'}
        </EmptyState>
      )}

      <ConfirmDialog
        open={clear}
        onClose={() => setClear(false)}
        title="Vider l’historique ?"
        description="Les entrées locales seront retirées."
      >
        <div className="dialog-actions">
          <Button variant="outline" className="btn-ghost-outline" onClick={() => setClear(false)}>
            Annuler
          </Button>
          <Button
            className="btn-solid"
            onClick={() => {
              clearHistory();
              setClear(false);
            }}
          >
            Vider
          </Button>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(retry)}
        onClose={() => setRetry(null)}
        title="Relancer le téléchargement ?"
        description={retry?.filename ?? ''}
      >
        <div className="dialog-actions">
          <Button variant="outline" className="btn-ghost-outline" onClick={() => setRetry(null)}>
            Annuler
          </Button>
          <Button
            className="btn-solid"
            onClick={() => {
              if (retry) launch(retry);
              setRetry(null);
            }}
          >
            Télécharger
          </Button>
        </div>
      </ConfirmDialog>
    </>
  );
}
