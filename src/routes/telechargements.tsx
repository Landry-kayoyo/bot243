import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, useEffect } from 'react';
import { Download, Trash2, ArrowUpRight } from 'lucide-react';
import { useApp } from '@/components/catalogue-state';
import { SearchBar, Button, ListItem, Badge, ConfirmDialog, EmptyState, dateText } from '@/components/catalogue-ui';
import { metadata, fileSize } from '@/lib/github';

export const Route = createFileRoute('/telechargements')({
  validateSearch: (s: Record<string, unknown>): { q?: string } =>
    typeof s['q'] === 'string' ? { q: s['q'] } : {},
  head: () => metadata('Téléchargements', 'Historique local des téléchargements lancés depuis KaliScope.'),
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
      <div className="page-title">
        <div>
          <span className="section-kicker">DANS CE NAVIGATEUR</span>
          <h1>
            Téléchargements <span>{history.length}</span>
          </h1>
        </div>
        <Button
          variant="ghost"
          size="icon"
          disabled={!history.length}
          aria-label="Vider l’historique"
          onClick={() => setClear(true)}
        >
          <Trash2 />
        </Button>
      </div>

      <SearchBar
        value={input}
        onChange={setInput}
        onSubmit={(val) => void navigate({ to: '/telechargements', search: { q: (val ?? input).trim() } })}
        placeholder="Rechercher un téléchargement…"
      />

      <p className="muted-note">
        Les téléchargements sont indiqués comme lancés : le navigateur ne confirme pas leur fin.
      </p>

      {items.length > 0 && (
        <>
          {/* Mobile: stacked cards */}
          <div className="download-history dl-mobile-cards">
            {items.map((h) => {
              const [owner = '', repo = ''] = h.project.split('/');
              return (
                <ListItem key={h.id}>
                  <div className="history-icon">
                    <Download size={18} />
                  </div>
                  <div className="history-text">
                    <Link
                      to="/projet/$proprietaire/$depot"
                      params={{ proprietaire: owner, depot: repo }}
                      className="dl-clamp-2"
                    >
                      {h.project}
                      <ArrowUpRight size={14} />
                    </Link>
                    <strong className="dl-clamp-2">{h.filename}</strong>
                    <span>
                      {h.version} · {dateText(h.date)} · {fileSize(h.size)}
                    </span>
                    <Badge variant="accent">Lancé</Badge>
                  </div>
                  <div className="history-actions">
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`Retélécharger ${h.filename}`}
                      onClick={() => setRetry(h)}
                    >
                      <Download />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Retirer ${h.filename}`}
                      onClick={() => removeDownload(h.id)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </ListItem>
              );
            })}
          </div>

          {/* Desktop: responsive table */}
          <div className="dl-table-wrap">
            <table className="dl-table" aria-label="Historique des téléchargements">
              <thead>
                <tr>
                  <th>Projet</th>
                  <th>Fichier</th>
                  <th>Version</th>
                  <th>Taille</th>
                  <th>Date</th>
                  <th>Statut</th>
                  <th aria-label="Actions">Actions</th>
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
                        <Badge variant="accent">Lancé</Badge>
                      </td>
                      <td>
                        <div className="dl-table-actions">
                          <Button
                            variant="outline"
                            size="icon"
                            aria-label={`Retélécharger ${h.filename}`}
                            onClick={() => setRetry(h)}
                          >
                            <Download size={15} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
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
        <EmptyState title="Aucun téléchargement à afficher">
          Les téléchargements lancés apparaîtront ici. Modifiez la recherche si votre historique est masqué.
        </EmptyState>
      )}

      <ConfirmDialog
        open={clear}
        onClose={() => setClear(false)}
        title="Vider l’historique ?"
        description="Cette action retire toutes les entrées de ce navigateur, pas les fichiers téléchargés."
      >
        <div className="dialog-actions">
          <Button variant="outline" onClick={() => setClear(false)}>
            Annuler
          </Button>
          <Button
            onClick={() => {
              clearHistory();
              setClear(false);
            }}
          >
            Vider l’historique
          </Button>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(retry)}
        onClose={() => setRetry(null)}
        title="Relancer le téléchargement ?"
        description="Vérifiez le projet, sa licence et sa fiabilité avant de l’installer. Le fichier sera récupéré à nouveau, rien ne sera exécuté."
      >
        <p className="dl-clamp-2">{retry?.filename}</p>
        <div className="dialog-actions">
          <Button variant="outline" onClick={() => setRetry(null)}>
            Annuler
          </Button>
          <Button
            onClick={() => {
              if (retry) launch(retry);
              setRetry(null);
            }}
          >
            Confirmer le téléchargement
          </Button>
        </div>
      </ConfirmDialog>
    </>
  );
}
