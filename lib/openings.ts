type Book = Record<string, [string, string]>;
let book: Promise<Book> | undefined;

const families: Record<string,string> = {
  "King's Pawn Game": 'Abertura do Peão do Rei', "Queen's Pawn Game": 'Abertura do Peão da Dama',
  "King's Knight Opening": 'Abertura do Cavalo do Rei', "King's Gambit": 'Gambito do Rei',
  "Queen's Gambit": 'Gambito da Dama', "Queen's Gambit Accepted": 'Gambito da Dama Aceito',
  "Queen's Gambit Declined": 'Gambito da Dama Recusado', "King's Indian Defense": 'Defesa Índia do Rei',
  "King's Gambit Accepted": 'Gambito do Rei Aceito', "King's Gambit Declined": 'Gambito do Rei Recusado',
  'Italian Game': 'Abertura Italiana', 'Ruy Lopez': 'Abertura Espanhola', 'Scotch Game': 'Abertura Escocesa',
  'Sicilian Defense': 'Defesa Siciliana', 'Caro-Kann Defense': 'Defesa Caro-Kann',
  'French Defense': 'Defesa Francesa', 'English Opening': 'Abertura Inglesa',
  'Indian Defense': 'Defesa Índia', 'Slav Defense': 'Defesa Eslava', 'London System': 'Sistema Londres',
  'Vienna Game': 'Abertura Vienense', 'Scandinavian Defense': 'Defesa Escandinava',
  'Four Knights Game': 'Abertura dos Quatro Cavalos', 'Dutch Defense': 'Defesa Holandesa',
  'Russian Game': 'Defesa Petrov', 'Philidor Defense': 'Defesa Philidor',
};

export interface Opening { code: string; name: string; short: string }

export function lookupOpening(index: Book, fen: string): Opening | undefined {
  const found = index[fen.split(' ').slice(0, 3).join(' ')];
  if (!found) return;
  const [code, name] = found;
  const [family, variation] = name.split(': ');
  const short = families[family!] ?? family!.replace(/^(.+) Gambit$/, 'Gambito $1');
  const gambit = variation?.match(/^([^,:]+) Gambit(?:,|$)/);
  return { code, name, short: gambit ? 'Gambito ' + gambit[1] : short };
}

export async function opening(fen: string) {
  book ??= fetch(new URL('/openings/eco.json', location.href)).then(r => r.json());
  return lookupOpening(await book, fen);
}
