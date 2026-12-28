/**
 * Traduction locale, volontairement limitée au vocabulaire de cybersécurité.
 * Les clés sont normalisées : minuscules, sans accents ni apostrophes.
 * Aucun appel réseau, aucune IA et aucun service externe ne sont utilisés.
 */
export const FRENCH_SEARCH_TERMS: Record<string, string> = {
  'analyse memoire': 'memory forensics',
  'forensique memoire': 'memory forensics',
  'memoire vive': 'memory forensics',
  'analyse disque': 'disk forensics',
  'forensique disque': 'disk forensics',
  'investigation numerique': 'digital forensics',
  'forensique numerique': 'digital forensics',
  'forensique': 'digital forensics',
  'renseignement open source': 'OSINT',
  'renseignement sources ouvertes': 'OSINT',
  'sources ouvertes': 'OSINT',
  'reseaux sociaux': 'social media OSINT',
  'reseau': 'network security',
  'securite reseau': 'network security',
  'scanner reseau': 'network scanner',
  'scan reseau': 'network scanner',
  'scanner': 'network scanner',
  'scan': 'network scanner',
  'surveillance reseau': 'network monitoring',
  'analyse paquets': 'packet analysis',
  'paquets reseau': 'packet analysis',
  'pare feu': 'firewall',
  'parefeu': 'firewall',
  'filtrage reseau': 'firewall',
  'securite web': 'web security',
  'scanner web': 'web security scanner',
  'vulnerabilites web': 'web vulnerability scanner',
  'test intrusion': 'penetration testing',
  'test d intrusion': 'penetration testing',
  'pentest': 'penetration testing',
  'scanner vulnerabilites': 'vulnerability scanner',
  'vulnerabilite': 'vulnerability scanner',
  'vulnerabilites': 'vulnerability scanner',
  'chasse aux bogues': 'bug bounty',
  'mots de passe': 'password cracking',
  'mot de passe': 'password cracking',
  'craquage mots de passe': 'password cracking',
  'cassage mot de passe': 'password cracking',
  'audit mots de passe': 'password auditing',
  'empreintes mots de passe': 'password hash cracking',
  'cryptographie': 'cryptography',
  'chiffrement': 'encryption',
  'dechiffrement': 'decryption',
  'retro ingenierie': 'reverse engineering',
  'ingenierie inverse': 'reverse engineering',
  'desassemblage': 'disassembly',
  'debogage': 'debugging',
  'analyse logiciels malveillants': 'malware analysis',
  'logiciel malveillant': 'malware analysis',
  'logiciels malveillants': 'malware analysis',
  'malware': 'malware analysis',
  'rancongiciel': 'ransomware',
  'analyse statique': 'static analysis',
  'analyse dynamique': 'dynamic analysis',
  'bac a sable': 'malware sandbox',
  'renseignement menaces': 'threat intelligence',
  'renseignement sur les menaces': 'threat intelligence',
  'menaces': 'threat intelligence',
  'detection intrusions': 'intrusion detection',
  'reponse incident': 'incident response',
  'reponse aux incidents': 'incident response',
  'journaux': 'log analysis',
  'analyse journaux': 'log analysis',
  'securite cloud': 'cloud security',
  'securite conteneurs': 'container security',
  'conteneurs': 'container security',
  'devsecops': 'DevSecOps',
  'securite integration continue': 'CI security',
  'securite wifi': 'wireless security',
  'wifi': 'wireless security',
  'reseau sans fil': 'wireless security',
  'reconnaissance': 'recon',
  'reconnaissance reseau': 'network reconnaissance',
  'enumeration': 'enumeration',
  'collecte informations': 'reconnaissance',
  'equipe rouge': 'red team',
  'equipe bleue': 'blue team',
  'durcissement': 'hardening',
  'securite linux': 'linux security',
  'steganographie': 'steganography',
  'steganalyse': 'steganalysis',
  'exploitation': 'exploitation',
  'post exploitation': 'post exploitation',
  'elevation privileges': 'privilege escalation',
  'injection sql': 'SQL injection',
  'ingenierie sociale': 'social engineering',
  'hameconnage': 'phishing',
};

export function normalizeFrenchSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const entries = Object.entries(FRENCH_SEARCH_TERMS).sort((a, b) => b[0].length - a[0].length);
const lookup = new Map(entries);
const alternatives = entries.map(([term]) => escapeRegExp(term)).join('|');
const pattern = new RegExp(`(^|[^a-z0-9_])(${alternatives})(?=$|[^a-z0-9_])`, 'g');

/** Translate known French phrases while leaving unknown words and GitHub qualifiers intact. */
export function translateFrenchQuery(input: string): string {
  const normalized = normalizeFrenchSearch(input);
  if (!normalized) return '';
  return normalized.replace(pattern, (_match, prefix: string, term: string) => {
    return `${prefix}${lookup.get(term) ?? term}`;
  });
}
