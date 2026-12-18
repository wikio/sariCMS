// components/layout/SiteDataContext.tsx
'use client';

import { createContext, useContext } from 'react';
import type { Config, Menu } from '@/types';

/**
 * Configuration et menu du site, déjà chargés par le layout serveur.
 *
 * Le layout `app/[locale]/layout.tsx` lit `getConfig()` et `getMenu()` une fois
 * par rendu serveur et les passe à `SiteWrapper`. Une page cliente qui a
 * besoin des coordonnées de la société ou des liens sociaux — le formulaire de
 * contact, par exemple — les redemandait jusqu'ici au navigateur au montage :
 * deux appels au CMS supplémentaires à chaque affichage, pour des données que
 * la page venait de recevoir. Le contexte les met à disposition sans requête.
 *
 * Absent (test unitaire, rendu isolé), le hook renvoie `null` et l'appelant
 * retombe sur son propre chargement.
 */
export interface SiteData {
  config: Config;
  menu: Menu;
}

const SiteDataContext = createContext<SiteData | null>(null);

export function SiteDataProvider({ value, children }: { value: SiteData; children: React.ReactNode }) {
  return <SiteDataContext.Provider value={value}>{children}</SiteDataContext.Provider>;
}

export function useSiteData(): SiteData | null {
  return useContext(SiteDataContext);
}
