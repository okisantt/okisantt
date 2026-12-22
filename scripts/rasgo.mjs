// Desenha o calendário de contribuições do GitHub como a borda de um papel rasgado:
// quanto mais contribuições no dia, mais fundo o rasgo. Sem dependências.
//
//   GITHUB_TOKEN=... node scripts/rasgo.mjs <pasta de saída> [usuário]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [pasta = 'dist', usuario = process.env.GITHUB_REPOSITORY_OWNER ?? 'okisantt'] = process.argv.slice(2);
const letras = JSON.parse(readFileSync(new URL('./letras.json', import.meta.url), 'utf8'));

const IDIOMAS = {
  pt: { sufixo: '', numero: 'pt-BR', total: 'contribuições no último ano', nota: 'Cada fiapo é um dia no GitHub', meses: 'jan fev mar abr mai jun jul ago set out nov dez'.split(' ') },
  en: { sufixo: '-en', numero: 'en-US', total: 'contributions in the last year', nota: 'Each fibre is a day on GitHub', meses: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ') },
};
const FORMATOS = {
  largo: { sufixo: '', w: 1200, h: 300, base: 128, fundo: 122, margem: 48, numero: [66, 82], total: [17, 110], nota: [15, 110], mes: 15, passo: 1 },
  celular: { sufixo: '-celular', w: 720, h: 420, base: 178, fundo: 170, margem: 40, numero: [92, 108], total: [27, 150], nota: null, mes: 24, passo: 2 },
};

/** Números pseudoaleatórios com semente, para o desenho só mudar quando os dados mudam. */
function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Texto em curvas (Montserrat): uma imagem no README não carrega fontes de fora. */
function escreve(texto, { x, y, tamanho, peso = 500, cor = '#fff', opacidade = 1, ancora = 'inicio' }) {
  const fonte = letras[peso];
  const glifos = [...texto].map((letra) => fonte[letra] ?? fonte[' '] ?? [260, '']);
  const largura = glifos.reduce((soma, [avanco]) => soma + avanco, 0);
  const escala = tamanho / 1000;
  let caneta = 0;
  const curvas = glifos.map(([avanco, d]) => {
    const parte = d ? `<path transform="translate(${caneta})" d="${d}"/>` : '';
    caneta += avanco;
    return parte;
  }).join('');
  const inicio = ancora === 'fim' ? x - largura * escala : ancora === 'meio' ? x - (largura * escala) / 2 : x;
  return `<g transform="translate(${inicio.toFixed(1)} ${y}) scale(${escala})" fill="${cor}" opacity="${opacidade}">${curvas}</g>`;
}

async function calendario() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('Defina GITHUB_TOKEN.');
  const resposta = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': usuario },
    body: JSON.stringify({
      query: 'query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}',
      variables: { login: usuario },
    }),
  });
  const { data, errors } = await resposta.json();
  if (!data?.user) throw new Error(errors?.[0]?.message ?? `O GitHub respondeu ${resposta.status}.`);
  const { totalContributions: total, weeks } = data.user.contributionsCollection.contributionCalendar;
  return { total, dias: weeks.flatMap((semana) => semana.contributionDays).map((dia) => ({ data: dia.date, vezes: dia.contributionCount })) };
}

/** Borda de baixo da folha: base irregular, com um corte na posição de cada dia que teve contribuição. */
function borda(dias, { w, base, fundo }, semente, desvio) {
  const aleatorio = sorteio(semente);
  const maximo = Math.max(1, ...dias.map((dia) => dia.vezes));
  const largura = w / dias.length;
  let onda = 0;
  const pontos = [];
  const cortes = dias.map((dia) => (dia.vezes ? (0.16 + 0.84 * Math.sqrt(dia.vezes / maximo)) * fundo : 0));
  cortes.forEach((corte, i) => {
    onda = onda * 0.8 + (aleatorio() - 0.5) * 9;
    const y = base + desvio + onda;
    // entre dois dias seguidos com contribuição o papel não volta inteiro: o rasgo fica contínuo
    const ponte = 0.6 * Math.min(corte, cortes[i - 1] ?? 0);
    pontos.push([i * largura, y + ponte + (aleatorio() - 0.5) * 6]);
    pontos.push([(i + 0.3 + aleatorio() * 0.4) * largura, y + corte * (0.92 + aleatorio() * 0.08) + aleatorio() * 5]);
  });
  pontos.push([w, base + desvio + onda]);
  return `M0-20L${pontos.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')}L${w}-20Z`;
}

function desenha({ total, dias }, idioma, formato) {
  const { w, h, margem } = formato;
  const numero = total.toLocaleString(idioma.numero);
  const folha = borda(dias, formato, 21, 0);
  const sombra = borda(dias, formato, 7, 13);
  const meses = dias.flatMap((dia, i) => (dia.data.endsWith('-01') ? [[(i + 0.5) * (w / dias.length), Number(dia.data.slice(5, 7)) - 1]] : []));
  const rotulos = meses
    .filter(([x], i) => i % formato.passo === 0 && x > margem && x < w - margem)
    .map(([x, mes]) => escreve(idioma.meses[mes], { x, y: h - 22, tamanho: formato.mes, opacidade: 0.55, ancora: 'meio' })).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${numero} ${idioma.total}"><style>.f{animation:f 2s cubic-bezier(.2,.75,.15,1) both}.s{animation:f 2.5s cubic-bezier(.2,.75,.15,1) both}@keyframes f{from{transform:translateY(-${h}px)}}@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style><defs><linearGradient id="g" x2=".07" y2="1"><stop stop-color="#b3263c"/><stop offset=".28" stop-color="#7c1527"/><stop offset=".55" stop-color="#a3223a"/><stop offset=".8" stop-color="#5d0e1c"/><stop offset="1" stop-color="#99203a"/></linearGradient><clipPath id="r"><rect width="${w}" height="${h}" rx="${w > 1000 ? 14 : 20}"/></clipPath></defs><g clip-path="url(#r)"><rect width="${w}" height="${h}" fill="#050304"/><path class="s" d="${sombra}" fill="#3a0810"/><g class="f"><path d="${folha}" fill="url(#g)"/>${escreve(numero, { x: margem - 3, y: formato.numero[1], tamanho: formato.numero[0], peso: 200 })}${escreve(idioma.total, { x: margem, y: formato.total[1], tamanho: formato.total[0], opacidade: 0.88 })}${formato.nota ? escreve(idioma.nota, { x: w - margem, y: formato.nota[1], tamanho: formato.nota[0], opacidade: 0.72, ancora: 'fim' }) : ''}</g>${rotulos}</g></svg>`;
}

const dados = process.env.RASGO_DADOS ? JSON.parse(readFileSync(process.env.RASGO_DADOS, 'utf8')) : await calendario();
mkdirSync(pasta, { recursive: true });
for (const idioma of Object.values(IDIOMAS)) {
  for (const formato of Object.values(FORMATOS)) {
    writeFileSync(join(pasta, `rasgo${formato.sufixo}${idioma.sufixo}.svg`), desenha(dados, idioma, formato));
  }
}
console.log(`${dados.total} contribuições em ${dados.dias.length} dias`);
