import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Readme, findDemos, resolveReadmeUrl } from '@/components/project-readme';
import type { Repository } from '@/lib/catalogue';

const repo: Repository = {
  id: 1,
  name: 'audit',
  full_name: 'community/audit',
  description: null,
  stargazers_count: 10,
  language: 'TypeScript',
  license: null,
  updated_at: '2026-12-01T12:00:00Z',
  html_url: 'https://github.com/community/audit',
  default_branch: 'dev/security',
  archived: false,
};

describe('Aperçu du README', () => {
  it('résout les images relatives depuis le chemin du README et la vraie branche', () => {
    expect(resolveReadmeUrl('../images/screen.png', repo, 'docs/README.md', true)).toBe(
      'https://raw.githubusercontent.com/community/audit/dev/security/images/screen.png',
    );
  });

  it('découvre et résout les vidéos hébergées dans le dépôt', () => {
    expect(findDemos('Voir https://github.com/community/audit/blob/dev/security/demo.mp4', repo)).toContain(
      'https://raw.githubusercontent.com/community/audit/dev/security/demo.mp4',
    );
  });

  it('ouvre une image du README dans un aperçu agrandi au clic', async () => {
    render(
      <Readme
        content="![Capture de démonstration](https://github.com/community/audit/blob/dev/security/screen.png)"
        repo={repo}
      />,
    );

    const imageButton = await screen.findByRole('button', { name: 'Agrandir : Capture de démonstration' });
    fireEvent.click(imageButton);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    expect(screen.getByRole('dialog').querySelector('img')).toHaveAttribute(
      'src',
      'https://raw.githubusercontent.com/community/audit/dev/security/screen.png',
    );
  });

  it('propose un aperçu agrandi pour les vidéos hébergées dans le README', async () => {
    render(
      <Readme
        content='<video><source src="https://github.com/community/audit/blob/dev/security/demo.mp4" type="video/mp4"></video>'
        repo={repo}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir la vidéo dans un aperçu agrandi' }));

    await waitFor(() => {
      expect(screen.getByRole('dialog').querySelector('video')).toHaveAttribute(
        'src',
        'https://raw.githubusercontent.com/community/audit/dev/security/demo.mp4',
      );
    });
  });
});
