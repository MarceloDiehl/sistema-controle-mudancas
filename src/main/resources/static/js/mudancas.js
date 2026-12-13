/* =====================================================================================================
   Controle de Demandas de Mudanças · DITIC-DSUP · TJRS
   Telas em JavaScript puro (sem frameworks; o visual usa o Bootstrap 5 local). Um arquivo só, em três partes:
     1. Comunicação com o servidor (API do Spring Boot)
     2. Relatório de execução em PDF (gerador próprio, sem bibliotecas)
     3. Aplicação: estado, telas e eventos
   Os dados (demandas, equipe, catálogos e valores do custo) vêm do banco, pela API; as regras de status,
   permissão e custo são validadas no servidor. A tela só guarda no
   navegador as preferências de exibição (aba e visualização).
   Segurança: todo texto vindo de dados passa por esc() antes de entrar no HTML; nada de eval/new Function;
   nenhum recurso externo.
   ===================================================================================================== */
(function () {
  'use strict';

  // ================================================================== 1. servidor
  // A sessão fica num cookie do servidor. O token CSRF chega no cookie XSRF-TOKEN e volta no cabeçalho X-XSRF-TOKEN.
  class ErroApi extends Error {
    constructor(status, mensagem) { super(mensagem); this.status = status; }
  }
  function lerCookie(nome) {
    const par = document.cookie.split('; ').find((c) => c.startsWith(nome + '='));
    return par ? decodeURIComponent(par.slice(nome.length + 1)) : '';
  }
  async function api(metodo, caminho, corpo) {
    const op = { method: metodo, credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (metodo !== 'GET') {
      // a saída da conta apaga o token: pede um novo antes de alterar qualquer coisa
      if (!lerCookie('XSRF-TOKEN')) await fetch('api/sessao', { credentials: 'same-origin' }).catch(() => null);
      op.headers['X-XSRF-TOKEN'] = lerCookie('XSRF-TOKEN');
    }
    if (corpo !== undefined) { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(corpo); }
    let r;
    try { r = await fetch('api/' + caminho, op); } catch (e) { throw new ErroApi(0, 'Sem conexão com o servidor. Confira a rede e tente de novo.'); }
    const txt = await r.text();
    let dados = null;
    try { dados = txt ? JSON.parse(txt) : null; } catch (e) { dados = null; }
    if (!r.ok) {
      const msg = (dados && dados.mensagem) || 'O servidor respondeu com erro (' + r.status + ').';
      if (r.status === 401 && caminho !== 'login' && caminho !== 'sessao') sessaoEncerrada(msg);
      throw new ErroApi(r.status, msg);
    }
    return dados;
  }

  // ================================================================== 2. relatório de execução (PDF)
  /* Relatório de execução de mudança: PDF gerado no navegador, sem bibliotecas (Helvetica padrão, A4) */
  const RelatorioPDF = (function () {
    const LARG = { H: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500], B: [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556] };

    // Unicode → WinAnsi (cp1252); o que não existe vira "?"
    const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
    const cod = (ch) => { const c = ch.codePointAt(0); if (c < 128 || (c >= 0xA0 && c <= 0xFF)) return c; return CP1252[c] || 63; };
    const largura = (txt, f, t) => { let w = 0; for (const ch of String(txt)) w += LARG[f][cod(ch)] || 500; return (w * t) / 1000; };
    const escPdf = (txt) => { let o = ''; for (const ch of String(txt)) { const c = cod(ch); o += c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : String.fromCharCode(c); } return o; };

    // quebra o texto em linhas que cabem na largura (respeita \n)
    function quebrar(txt, f, t, max) {
      const linhas = [];
      String(txt || '').split('\n').forEach((par) => {
        const pal = par.split(/ +/); let l = '';
        pal.forEach((p) => {
          const tenta = l ? l + ' ' + p : p;
          if (largura(tenta, f, t) <= max || !l) l = tenta; else { linhas.push(l); l = p; }
        });
        linhas.push(l);
      });
      return linhas;
    }

    // gerador mínimo de PDF (A4, Helvetica e Helvetica-Bold, texto e linhas)
    function NovoPdf() {
      const A = 842; const paginas = [];
      let atual = null;
      const api = {
        pagina() { atual = []; paginas.push(atual); return api; },
        texto(x, y, txt, o) {
          o = o || {}; const f = o.negrito ? 'B' : 'H'; const t = o.tam || 10;
          let xx = x; if (o.alinha === 'centro') xx = x - largura(txt, f, t) / 2; else if (o.alinha === 'direita') xx = x - largura(txt, f, t);
          atual.push('BT /' + (f === 'B' ? 'F2' : 'F1') + ' ' + t + ' Tf ' + xx.toFixed(2) + ' ' + (A - y).toFixed(2) + ' Td (' + escPdf(txt) + ') Tj ET');
        },
        linha(x1, y1, x2, y2) { atual.push('0.4 w ' + x1.toFixed(2) + ' ' + (A - y1).toFixed(2) + ' m ' + x2.toFixed(2) + ' ' + (A - y2).toFixed(2) + ' l S'); },
        caixa(x, y, w, h) { atual.push('0.4 w ' + x.toFixed(2) + ' ' + (A - y - h).toFixed(2) + ' ' + w.toFixed(2) + ' ' + h.toFixed(2) + ' re S'); },
        bytes() {
          const obj = []; const add = (s) => { obj.push(s); return obj.length; };
          const cat = add('<< /Type /Catalog /Pages 2 0 R >>');
          add(''); // páginas, preenchido abaixo
          const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
          const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
          const kids = [];
          paginas.forEach((p) => {
            const conteudo = p.join('\n');
            const c = add('<< /Length ' + conteudo.length + ' >>\nstream\n' + conteudo + '\nendstream');
            kids.push(add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >> >> /Contents ' + c + ' 0 R >>'));
          });
          obj[1] = '<< /Type /Pages /Kids [' + kids.map((k) => k + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>';
          let s = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offs = [];
          obj.forEach((o, i) => { offs.push(s.length); s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
          const xref = s.length;
          s += 'xref\n0 ' + (obj.length + 1) + '\n0000000000 65535 f \n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
          s += 'trailer\n<< /Size ' + (obj.length + 1) + ' /Root ' + cat + ' 0 R /Info << /Title (' + escPdf('Relatório de Execução de Mudança') + ') /Producer (DITIC-DSUP Controle de Mudanças) >> >>\nstartxref\n' + xref + '\n%%EOF';
          const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
          return b;
        }
      };
      return api;
    }

    // ------------------------------------------------------------------ relatório no layout do modelo-mestre
    // r = { lugar, acionamento, execucao, servicos: {predio, desinst, local, inst}, origem: [], destino: [], custo, itens: [], global }
    function gerarRelatorioPDF(r) {
      const pdf = NovoPdf().pagina();
      const L = 85; const R = 510; const W = R - L; const M = L + W / 2; const Q = W / 4;
      const T = 10; // tamanho da tabela
      let y = 78;
      pdf.texto(297.5, y, 'RELATÓRIO DE EXECUÇÃO DE MUDANÇA/INSTALAÇÃO', { negrito: true, tam: 11, alinha: 'centro' });
      y += 25;
      ['Direção de Tecnologia da Informação e Comunicação', 'Departamento de Suporte', 'Serviço de Projetos e Contrato de Suporte'].forEach((l) => { pdf.texto(297.5, y, l, { negrito: true, tam: 10.5, alinha: 'centro' }); y += 13; });
      let topo = y - 4;
      // linha de duas células com texto centralizado (quebra se precisar)
      // negritoB: a segunda célula pode ter peso diferente da primeira (o valor do custo vai em negrito)
      const duas = (a, b, negrito, negritoB = negrito) => {
        const la = quebrar(a, negrito ? 'B' : 'H', T, W / 2 - 12); const lb = quebrar(b, negritoB ? 'B' : 'H', T, W / 2 - 12);
        const n = Math.max(la.length, lb.length); const h = n * 12 + 5;
        la.forEach((l, i) => pdf.texto(L + W / 4, topo + 12 + i * 12, l, { negrito, tam: T, alinha: 'centro' }));
        lb.forEach((l, i) => pdf.texto(M + W / 4, topo + 12 + i * 12, l, { negrito: negritoB, tam: T, alinha: 'centro' }));
        pdf.caixa(L, topo, W, h); pdf.linha(M, topo, M, topo + h); topo += h;
      };
      const quatro = (vals, negrito) => {
        const h = 17;
        vals.forEach((v, i) => pdf.texto(L + Q * i + Q / 2, topo + 12, v, { negrito, tam: T, alinha: 'centro' }));
        pdf.caixa(L, topo, W, h); [1, 2, 3].forEach((i) => pdf.linha(L + Q * i, topo, L + Q * i, topo + h)); topo += h;
      };
      duas('Data do Acionamento:', 'Data da Execução', true);
      duas(r.acionamento || ' ', r.execucao || ' ', false);
      quatro(['Mudança de Prédio', 'Desinstalação', 'Mudança de Local', 'Instalação'], false);
      const s = r.servicos || {};
      quatro([s.predio, s.desinst, s.local, s.inst].map((x) => (x ? '( X )' : '(   )')), false);
      duas('Local de origem:', 'Local de destino:', true);
      // um local por linha, sem a), b): o que muda entre origem e destino é o DMP, e o local da demanda fica na mesma linha nas duas colunas
      const lista = (itens, largMax) => {
        const out = []; itens.filter(Boolean).forEach((it) => { quebrar(it, 'H', T, largMax - 30).forEach((l) => out.push(l)); });
        return out;
      };
      const lo = lista(r.origem || [], W / 2); const ld = lista(r.destino || [], W / 2);
      const hl = Math.max(80, Math.max(lo.length, ld.length) * 12.5 + 14);
      lo.forEach((l, i) => pdf.texto(L + 14, topo + 15 + i * 12.5, l, { tam: T }));
      ld.forEach((l, i) => pdf.texto(M + 14, topo + 15 + i * 12.5, l, { tam: T }));
      pdf.caixa(L, topo, W, hl); pdf.linha(M, topo, M, topo + hl); topo += hl;
      duas('Custo (aproximado):', r.custo || ' ', false, true);
      // corpo do relatório, numa caixa que segue até o fim (quebra de página se precisar)
      const LH = 18; const TB = 10.5; let cx = topo; let yy = topo + 16;
      const fechaCaixa = (fim) => { pdf.caixa(L, cx, W, fim - cx); };
      const garante = () => { if (yy > 790) { fechaCaixa(800); pdf.pagina(); cx = 60; yy = 76; } };
      quebrar('Em atendimento à demanda solicitada a esse DITIC-DSUP, referente às mudanças de equipamentos de informática' + (r.lugar ? ' no ' + r.lugar : '') + ', informo que foram realizadas:', 'H', TB, W - 12)
        .forEach((l) => { garante(); pdf.texto(L + 5, yy, l, { tam: TB }); yy += LH; });
      yy += LH * 0.6;
      (r.itens || []).filter((x) => String(x).trim()).forEach((it, i) => {
        quebrar(it.trim(), 'H', TB, R - (L + 46) - 8).forEach((l, j) => { garante(); if (!j) pdf.texto(L + 28, yy, (i + 1) + ' -', { tam: TB }); pdf.texto(L + 46, yy, l, { tam: TB }); yy += LH; });
      });
      yy += LH * 0.6;
      (r.notas || []).forEach((n) => quebrar(n, 'H', TB, R - (L + 46) - 8).forEach((l) => { garante(); pdf.texto(L + 46, yy, l, { tam: TB }); yy += LH; }));
      if (r.global) { garante(); pdf.texto(L + 46, yy, 'Custo incluído no valor global do contrato.', { tam: TB }); yy += LH; }
      yy += LH * 0.6; garante(); pdf.texto(L + 46, yy, 'Era o que cabia informar.', { tam: TB }); yy += LH;
      fechaCaixa(Math.max(yy + 6, cx === 60 ? yy + 6 : 755));
      return pdf.bytes();
    }

    return { gerar: gerarRelatorioPDF };
  })();

  // ================================================================== 3. aplicação

  // ------------------------------------------------------------------ constantes da tela
  // paleta das cores da Equipe (a cor escolhida fica no cadastro da pessoa)
  // tons fechados das mesmas famílias das cores dos status (petróleo, âmbar, violeta, grafite, verde, laranja, azul e
  // vinho), todos com contraste de pelo menos 5:1 com as iniciais brancas
  const CORES_EQUIPE = ['#2E6F7A', '#86650F', '#6553A0', '#4F5B69', '#2B7A4B', '#A9561F', '#2D5C9C', '#9E3F3A'];
  // cores da paleta antiga, que continuam gravadas no cadastro de quem já existia: aparecem como a equivalente nova
  const COR_ANTIGA = { '#3E7C8A': '#2E6F7A', '#8A6B3D': '#86650F', '#7B6397': '#6553A0', '#5A6370': '#4F5B69', '#4F7A4A': '#2B7A4B', '#A0573C': '#A9561F', '#3D5F8F': '#2D5C9C', '#8C4F72': '#9E3F3A' };
  // a carga compartilhada do administrador aparece como uma pessoa só, "Administrador" (por dentro, 'coordenador')
  const COORD = 'coordenador';
  const COORD_USR = { id: COORD, nome: 'Administrador', curto: 'Administrador', ini: 'AD', cor: '#374151', ativo: true };
  const SISTEMA = { id: 'sistema', nome: 'Sistema (automático)', curto: 'Sistema', ini: 'SI', cor: '#9AA3AE' };
  // demanda excluída fica na lixeira por este número de dias (a remoção definitiva é do servidor)
  const DIAS_LIXEIRA = 30;
  // situações em aberto (ainda dão trabalho para alguém)
  const ABERTAS = ['nova', 'acionada', 'atendimento', 'pendente'];
  // complexidade: Baixa, Normal (padrão) ou Alta; o gráfico tem 3 barras verticais e acende 1, 2 ou 3
  const COMPLEX = [['baixa', 'Baixa', 1], ['normal', 'Normal', 2], ['alta', 'Alta', 3]];
  const complexDe = (d) => COMPLEX.find((c) => c[0] === (d && d.complexidade)) || COMPLEX[1];
  const opcoesCx = (sel) => COMPLEX.map(([v, rot]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${rot}</option>`).join('');
  function barrasCx(d, comTexto) {
    const [v, rot] = complexDe(d);
    return `<span class="cx" title="Complexidade ${rot}"><span class="cx-barras cx-${v}" role="img" aria-label="Complexidade ${rot}"><i></i><i></i><i></i></span>${comTexto ? `<span class="cx-rot">${rot}</span>` : ''}</span>`;
  }
  const SITUACOES = [
    { id: 'nova', nome: 'Pendentes', um: 'Pendente', cor: 'nova', dica: 'Mostrar só as demandas pendentes, ainda sem acionamento' },
    { id: 'acionada', nome: 'Acionadas', um: 'Acionada', cor: 'acio', dica: 'Mostrar só as demandas acionadas' },
    { id: 'atendimento', nome: 'Em Atendimento', um: 'Em atendimento', cor: 'aten' },
    { id: 'pendente', nome: 'Para Validação', um: 'Para validação', cor: 'pend', dica: 'Para validação: o atendimento terminou e aguarda a conclusão' },
    { id: 'concluida', nome: 'Concluídas', um: 'Concluída', cor: 'conc' },
    { id: 'cancelada', nome: 'Canceladas', um: 'Cancelada', cor: 'canc' }
  ];
  const RE_SEI = /^\d\.\d{4}\.\d{4}\/\d{6}-\d$/;
  const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  // preferências de exibição deste navegador (os dados ficam no servidor)
  const CHAVE_PREF = 'ditic-dsup-mudancas-preferencias';
  // linhas: 10 por folha; post-its: 8 (4 × 2)
  const porFolha = () => (E.vista === 'postits' ? 8 : 10);

  // ------------------------------------------------------------------ catálogos (vêm do banco)
  // CAT.locais: [{ nome, tipo, regiao }]; CAT.empresas: [{ nome, pagaPorServico, servicos: [] }]
  const CAT = { locais: [], empresas: [], regiao: {}, nomes: [] };
  function aplicarCatalogo(c) {
    CAT.locais = c.locais; CAT.empresas = c.empresas;
    CAT.regiao = Object.fromEntries(c.locais.map((l) => [l.nome, l.regiao]));
    CAT.nomes = c.locais.map((l) => l.nome).sort((a, b) => normal(a).localeCompare(normal(b), 'pt-BR'));
  }
  const nomesEmpresas = () => CAT.empresas.map((e) => e.nome);
  const servicosDe = (emp) => ((CAT.empresas.find((e) => e.nome === emp) || {}).servicos || []);
  const pagaPorServico = (emp) => !!(CAT.empresas.find((e) => e.nome === emp) || {}).pagaPorServico;
  // WECOM: só a Infraestrutura usa o metro linear, que é opcional
  const usaMetro = (emp, serv) => emp === 'WECOM' && serv === 'Infraestrutura';
  const opcoesServ = (emp, sel) => `<option value="">Escolher serviço…</option>${servicosDe(emp).map((x) => `<option ${sel === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;

  // ------------------------------------------------------------------ valores em reais
  const centavos = (v) => Math.round(v * 100);
  const moeda = (c) => 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const reais = (c) => 'R$' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const valorCampo = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // aceita 125,00 / 1.250,00 / 125.00; devolve null se não for um valor maior que zero
  function lerValor(t) {
    let s = String(t).replace(/\s|R\$/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    return /^\d{1,7}(\.\d{1,2})?$/.test(s) && Number(s) > 0 ? Number(s) : null;
  }

  // ------------------------------------------------------------------ estado
  function lerPreferencias() {
    try { return JSON.parse(localStorage.getItem(CHAVE_PREF)) || {}; } catch (e) { return {}; }
  }
  const pref = lerPreferencias();
  const E = {
    _anim: {}, _k: {},
    // sessão: id da pessoa, perfil (COORDENADOR = administrador | TECNICO) e se os dados já foram carregados
    usuario: null, perfil: null, carregado: false,
    demandas: [], pessoas: [], equipe: [], lixeira: [], solicitacoes: [], precos: null,
    sitAtivas: new Set(Array.isArray(pref.sitAtivas) && (pref.sitAtivas.length === 1 || pref.sitAtivas.length === SITUACOES.length) && pref.sitAtivas.every((v) => SITUACOES.some((x) => x.id === v)) ? pref.sitAtivas : ABERTAS),
    busca: '', filtroResp: '', filtroLocal: '', localQ: '', ordCol: 'ag', ordDir: 'desc', folha: 1,
    vista: pref.vista === 'postits' ? 'postits' : 'linhas',
    aberta: null, aba: 'dados',
    modal: null, modalDados: null,
    menu: null, toast: null, destaque: null,
    periodo: null, // filtro de período do agendamento: { de, ate } (AAAA-MM-DD; um dos dois pode ficar vazio)
    subRasc: {}, // serviço, quantidade, metro e descrição de subtickets alterados e ainda não salvos
    subDesc: {}, // subtickets com o campo de descrição aberto pelo +
    erros: {}
  };
  function guardarPreferencias() {
    try { localStorage.setItem(CHAVE_PREF, JSON.stringify({ sitAtivas: [...E.sitAtivas], vista: E.vista })); } catch (e) { /* navegador sem armazenamento */ }
  }
  // pessoas: técnicos (Equipe, recebem demandas) e o administrador (a carga dele é compartilhada)
  function aplicarPessoas(ls) {
    E.pessoas = ls;
    E.equipe = ls.filter((p) => p.perfil === 'TECNICO');
  }
  const trocarDemanda = (d) => { const i = E.demandas.findIndex((x) => x.id === d.id); if (i >= 0) E.demandas[i] = d; else E.demandas.push(d); return d; };

  // ------------------------------------------------------------------ utilidades
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usr = (id) => (id === COORD ? COORD_USR : id === 'sistema' ? SISTEMA : E.pessoas.find((u) => u.id === id));
  const porNome = (a, b) => normal(a.nome).localeCompare(normal(b.nome));
  const ativos = () => E.equipe.filter((u) => u.ativo).sort(porNome);
  const abertasDe = (id) => E.demandas.filter((d) => d.responsavel === id && ABERTAS.includes(d.situacao));
  const nomeUsr = (id) => (usr(id) ? usr(id).nome : (id || 'Sem responsável'));
  const sit = (id) => SITUACOES.find((s) => s.id === id);
  // em telas estreitas as abas rolam: mantém a ativa à vista
  // a peça em relevo das abas: parte de onde estava e desliza até a aba escolhida (sem animação, se o sistema pedir menos movimento)
  let cursorAntes = null;
  const menosMovimento = window.matchMedia('(prefers-reduced-motion: reduce)');
  function moverCursor(box, animar) {
    const c = box.querySelector('.sit-cursor'); const b = box.querySelector('.sit-aba[aria-selected="true"]'); if (!c || !b) return;
    const novo = [b.offsetLeft, b.offsetWidth];
    const pos = ([x, w]) => { c.style.transform = 'translateX(' + x + 'px)'; c.style.width = w + 'px'; };
    if (animar && cursorAntes && !menosMovimento.matches && (cursorAntes[0] !== novo[0] || cursorAntes[1] !== novo[1])) {
      c.style.transition = 'none'; pos(cursorAntes); void c.offsetWidth; c.style.transition = '';
    } else {
      c.style.transition = 'none'; pos(novo); void c.offsetWidth; c.style.transition = '';
    }
    pos(novo); cursorAntes = novo;
  }
  function mostrarAbaAtiva(redimensionou) {
    const box = document.querySelector('.sit-abas'); const b = box && box.querySelector('.sit-aba[aria-selected="true"]');
    if (box) moverCursor(box, !redimensionou);
    if (box && !box.dataset.ouve) { box.dataset.ouve = '1'; box.addEventListener('scroll', () => bordasAbas(box), { passive: true }); }
    if (box) bordasAbas(box);
    if (!b || box.scrollWidth <= box.clientWidth) return;
    const e = b.offsetLeft - box.offsetLeft; const d = e + b.offsetWidth;
    if (e < box.scrollLeft + 16) box.scrollLeft = Math.max(0, e - 16);
    else if (d > box.scrollLeft + box.clientWidth - 28) box.scrollLeft = d - box.clientWidth + 28;
    bordasAbas(box);
  }
  // esmaece só o lado que ainda tem abas escondidas
  function bordasAbas(box) {
    box.classList.toggle('rola-esq', box.scrollLeft > 2);
    box.classList.toggle('rola-dir', box.scrollLeft + box.clientWidth < box.scrollWidth - 2);
  }
  // aba ativa do filtro de situação: 'todas', 'abertas' (as 4 situações em aberto) ou o id de uma situação
  function abaSit() { return E.sitAtivas.size === 1 ? [...E.sitAtivas][0] : E.sitAtivas.size === SITUACOES.length ? 'todas' : 'abertas'; }
  const num4 = (n) => String(n).padStart(4, '0');
  const pad = (n) => String(n).padStart(2, '0');
  function hojeISO() { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function br(iso) { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return d + '/' + m + '/' + y; }
  function brHora(iso) { return br(iso) + (iso.length > 10 ? ' às ' + iso.slice(11, 16) : ''); }
  function semana(iso) { return DIAS_SEMANA[new Date(iso.slice(0, 10) + 'T12:00').getDay()]; }
  function dias(iso) { const a = new Date(iso.slice(0, 10) + 'T12:00'); const b = new Date(hojeISO() + 'T12:00'); return Math.round((a - b) / 864e5); }
  function agendaTexto(d) {
    if (!d.inicio) return 'Sem data agendada';
    if (!d.fim || d.fim === d.inicio) return br(d.inicio);
    return br(d.inicio) + ' até ' + br(d.fim);
  }
  const variosDias = (d) => !!d.fim && d.fim !== d.inicio;
  // a hora é a do início, no primeiro dia: 12/11/2026 às 09:00 até 13/11/2026
  function agendaComHora(d) {
    if (!d.inicio || !d.hora) return agendaTexto(d);
    return br(d.inicio) + ' às ' + d.hora + (variosDias(d) ? ' até ' + br(d.fim) : '');
  }
  function agendaCurta(d) { return d.inicio ? semana(d.inicio) + ', ' + agendaTexto(d) : 'Sem data'; }
  const demanda = (id) => E.demandas.find((d) => d.id === id);
  const normal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function fmtSei(v) {
    const g = String(v || '').replace(/\D/g, '').slice(0, 16);
    let o = g.slice(0, 1);
    if (g.length > 1) o += '.' + g.slice(1, 5);
    if (g.length > 5) o += '.' + g.slice(5, 9);
    if (g.length > 9) o += '/' + g.slice(9, 15);
    if (g.length > 15) o += '-' + g.slice(15, 16);
    return o;
  }
  // cor só no formato #RRGGBB (vem do cadastro da equipe; nada de texto livre dentro do style)
  const corOk = (c) => { const h = /^#[0-9a-f]{6}$/i.test(String(c)) ? String(c).toUpperCase() : '#4F5B69'; return COR_ANTIGA[h] || h; };
  function avatar(id, cls) {
    const u = usr(id);
    return u ? `<span class="avatar ${cls || ''} ${u.ativo === false ? 'inativo' : ''}" style="background:${corOk(u.cor)}" title="${esc(u.nome)}${u.ativo === false ? ' (excluído)' : ''}">${esc(u.ini)}</span>` : `<span class="avatar vazio ${cls || ''}">?</span>`;
  }
  // ------------------------------------------------------------------ responsável e bolinha azul
  // Carga de cada demanda: fica com o responsável em todas as etapas (a mudança automática de status não a move);
  // Concluída fica com o Setor, sem atribuição. O técnico que atendeu vem em d.tecnico.
  const nomeResp = (id) => (id === COORD ? 'Administrador' : id ? nomeUsr(id) : 'sem responsável');
  // "atribuída ao Administrador" / "atribuída a Ana"
  const atribuidaA = (id) => (id === COORD ? 'atribuída ao Administrador' : 'atribuída a ' + nomeResp(id));
  // aviso = { tipo: 'nova' | 'retornou' | 'atendimento' | 'pendente' | 'status', para, em }; some quando o card é aberto
  function textoAviso(a) {
    const quem = a.para === COORD ? 'o administrador' : (usr(a.para) ? usr(a.para).curto : '');
    if (a.tipo === 'pendente') return 'Para validação · com ' + quem + ' · ainda não aberta';
    if (a.tipo === 'status') return 'Status alterado · com ' + quem + ' · ainda não aberta';
    if (a.tipo === 'atendimento') return 'Em atendimento · com ' + quem + ' · ainda não aberta';
    return (a.tipo === 'nova' ? 'Nova para ' : 'Retornou para ') + quem + ' · ainda não aberta';
  }
  // quem está com a demanda: técnico, Administrador ou Setor (concluídas)
  function avatarCarga(d, cls) {
    if (d.situacao === 'concluida' && !d.responsavel) return `<span class="avatar ${cls || 'sm'} setor" title="Setor${d.tecnico ? ' · atendida por ' + esc(nomeUsr(d.tecnico)) : ''}">${svg(cls === 'xs' ? 10 : 12, '<path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/>', 2)}</span>`;
    return avatar(d.responsavel, cls || 'sm');
  }
  function cargaHtml(d) {
    const u = usr(d.responsavel);
    const nome = d.situacao === 'concluida' && !d.responsavel ? '<span class="resp-nome setor">Setor</span>' : `<span class="resp-nome">${u ? esc(u.curto) : 'Sem responsável'}</span>`;
    return nome + avatarCarga(d);
  }
  // Pendente cuja Data de Início chegou sem acionamento: bolinha vermelha, contorno vermelho e data em vermelho
  const vencida = (d) => d.situacao === 'nova' && !!d.inicio && d.inicio <= hojeISO();
  // As bolinhas são só para quem entrou e só nas demandas dele (o administrador: as da carga do Administrador).
  // Nos cards dos colegas elas não aparecem: a novidade não é para quem está olhando.
  const avisoMeu = (d) => !!E.usuario && !!d.aviso && String(d.aviso.para) === String(meuResp());
  const vencidaMinha = (d) => !!E.usuario && vencida(d) && String(d.responsavel) === String(meuResp());
  const pontoAviso = (d) => {
    const a = avisoMeu(d) ? d.aviso : null; const v = vencidaMinha(d);
    const azul = a ? `<span class="nv-ponto ${v ? 'par' : ''}" title="${esc(textoAviso(a))}"><span class="visually-hidden">${esc(textoAviso(a))}</span></span>` : '';
    return azul + (v ? `<span class="nv-ponto venc ${a ? 'par' : ''}" title="A Data de Início chegou e a demanda não foi acionada"><span class="visually-hidden">A Data de Início chegou e a demanda não foi acionada</span></span>` : '');
  };
  // o destinatário abriu o card: a novidade foi vista e a bolinha sai (chamado só no momento da abertura, em desenhar());
  // um colega (ou quem não entrou) abrindo o card não apaga o aviso de quem está com a demanda
  function marcarVisto() {
    const d = E.aberta && demanda(E.aberta);
    if (!d || !avisoMeu(d)) return;
    d.aviso = null;
    api('POST', 'mudancas/' + d.id + '/visto').catch(() => { /* a bolinha volta na próxima atualização da lista */ });
  }

  // ------------------------------------------------------------------ lixeira
  const diasRestantes = (x) => DIAS_LIXEIRA + dias(x.excluidaEm);

  function prazo(d) {
    // só a demanda Acionada conta os dias até passar a Em Atendimento: 02 dias, 01 dia, 120 dias (no máximo 3 dígitos)
    if (d.situacao !== 'acionada' || !d.inicio) return '';
    const ini = dias(d.inicio); if (ini <= 0) return '';
    const n = Math.min(ini, 999);
    return '<span class="badge prazo">' + String(n).padStart(2, '0') + (n === 1 ? ' dia' : ' dias') + '</span>';
  }

  // ------------------------------------------------------------------ ícones
  const svg = (w, body, extra) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${extra || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const I = {
    ajuda: svg(16, '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7"/><circle cx="12" cy="16.9" r=".4"/>', 1.9),
    menosP: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 8h10"/></svg>',
    maisP: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
    mais: '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M14 1a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1zM2 0a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V2a2 2 0 0 0-2-2z"/><path d="M8 4a.5.5 0 0 1 .5.5v3h3a.5.5 0 0 1 0 1h-3v3a.5.5 0 0 1-1 0v-3h-3a.5.5 0 0 1 0-1h3v-3A.5.5 0 0 1 8 4"/></svg>',
    busca: svg(15, '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>', 2.2),
    local: svg(14, '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
    agenda: svg(14, '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    check: svg(13, '<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.6),
    fechar: svg(18, '<path d="M6 6l12 12M18 6 6 18"/>'),
    copiar: svg(14, '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>'),
    pontos: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    lixo: svg(15, '<path d="M4 7h16"/><path d="M9 7V4.8h6V7"/><path d="M6.5 7l.9 12.2a1.5 1.5 0 0 0 1.5 1.3h6.2a1.5 1.5 0 0 0 1.5-1.3L17.5 7"/>', 1.9),
    baixar: svg(15, '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
    texto: svg(14, '<path d="M4 6h16M4 11h16M4 16h10"/>'),
    alerta: svg(16, '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.4h.01"/>'),
    triangulo: svg(22, '<path d="M10.3 4.2 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/>', 1.9),
    usuario: svg(18, '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 19.5c1.3-3.2 4-4.9 7.2-4.9s5.9 1.7 7.2 4.9"/>', 1.8),
    usuarioP: svg(16, '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 19.5c1.3-3.2 4-4.9 7.2-4.9s5.9 1.7 7.2 4.9"/>', 1.8),
    cadeadoP: svg(16, '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>', 1.8),
    olho: svg(17, '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>', 1.8),
    sair: svg(16, '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5M5 12h11"/>', 1.9),
    cadeado: svg(22, '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>', 1.8),
    setaBaixo: svg(14, '<path d="m6 9 6 6 6-6"/>', 2.2),
    checkG: svg(44, '<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.2),
    ticket: svg(14, '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 6v12" stroke-dasharray="2 2.2"/>', 1.8),
    pessoa: svg(14, '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 19.5c1.3-3.2 4-4.9 7.2-4.9s5.9 1.7 7.2 4.9"/>', 1.9),
    vLinhas: svg(17, '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="2.8"/>', 2),
    vPostits: svg(17, '<rect x="3.5" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="13" y="3.5" width="7.5" height="7.5" rx="1.5"/><rect x="3.5" y="13" width="7.5" height="7.5" rx="1.5"/><path d="M13 13h7.5v4.5L17.5 20.5H13z"/>', 1.9),
    xP: svg(12, '<path d="M6 6l12 12M18 6 6 18"/>', 2.4)
  };

  // ícones de visualização (linhas ou post-its), ao lado do filtro de Responsável
  function vistasHtml() {
    return `<div class="btn-group vistas" role="group" aria-label="Visualização">
      <button type="button" class="vista-btn" data-acao="vista" data-v="linhas" aria-pressed="${E.vista === 'linhas'}" aria-label="Ver em linhas" title="Ver em linhas">${I.vLinhas}</button>
      <button type="button" class="vista-btn" data-acao="vista" data-v="postits" aria-pressed="${E.vista === 'postits'}" aria-label="Ver em post-its" title="Ver em post-its">${I.vPostits}</button>
    </div>`;
  }
  // filtro de responsável: lista própria, com o número de demandas de cada um num círculo na cor da pessoa
  function filtroResp() {
    // todos os cards que estão com cada um, independente de aba, pesquisa e demais filtros
    const n = (id) => E.demandas.filter((d) => d.responsavel === id).length;
    const lista = ativos().concat(E.equipe.filter((x) => !x.ativo && (n(x.id) || E.filtroResp === x.id)).sort(porNome), [COORD_USR]);
    const max = Math.max(1, ...lista.map((x) => n(x.id)));
    const sel = E.filtroResp; const u = usr(sel); const aberto = E.menu === 'resp';
    const linha = (id, nome, av) => {
      const q = n(id); const on = sel === id;
      return `<button type="button" role="option" aria-selected="${on}" class="dropdown-item op-resp ${on ? 'escolhido' : ''}" data-acao="resp-escolher" data-v="${id}">
        ${av}
        <span class="op-txt"><span class="op-nome">${esc(nome)}</span>${`<span class="carga" aria-hidden="true"><i style="width:${Math.round((q / max) * 100)}%;background:${usr(id) ? corOk(usr(id).cor) : 'var(--accent)'}"></i></span>`}</span>
        <span class="op-n">${q}</span>
        <span class="op-check" aria-hidden="true">${on ? I.check : ''}</span>
      </button>`;
    };
    return `<div class="menu-ancora filtro filtro-resp ${sel ? 'ativo' : ''} ${aberto ? 'aberto' : ''}">
      <button type="button" class="filtro-btn" data-acao="resp-pop" aria-haspopup="listbox" aria-expanded="${aberto}" aria-label="Filtrar por responsável${sel ? ': ' + esc(u ? u.nome : 'sem responsável') : ''}">
        <span class="filtro-ico">${I.pessoa}</span>
        <span class="filtro-nome">${sel ? esc((lista.find((x) => x.id === sel) || u || { nome: 'Sem responsável' }).nome) : 'Responsável'}</span>
        ${sel ? `<span class="filtro-n" title="Demandas com ${esc((lista.find((x) => x.id === sel) || u || { nome: '' }).nome)} no momento">${n(sel)}</span>` : `<span class="filtro-seta">${I.setaBaixo}</span>`}
      </button>
      ${sel ? `<button type="button" class="filtro-limpa" data-acao="resp-escolher" data-v="" aria-label="Limpar filtro de responsável" title="Limpar filtro">${I.xP}</button>` : ''}
      ${aberto ? `<div class="dropdown-menu show pop-resp" role="listbox" aria-label="Responsável">
        <div class="pop-cab"><span>Responsável</span><span>Demandas</span></div>
        ${lista.map((x) => linha(x.id, x.nome + (x.ativo ? '' : ' (excluído)'), avatar(x.id, 'sm'))).join('')}
      </div>` : ''}
    </div>`;
  }

  // Minhas demandas: chave que, com um clique, mostra só o que está com quem entrou (para o administrador, a carga do Administrador)
  const meuResp = () => (ehGestor() ? COORD : E.usuario);
  function filtroComigo() {
    if (!E.usuario) return '';
    const eu = meuResp(); const on = E.filtroResp === eu;
    return `<div class="filtro filtro-comigo ${on ? 'ativo' : ''}">
      <button type="button" class="filtro-btn" data-acao="comigo" role="switch" aria-checked="${on}" title="${ehGestor() ? 'Só as demandas com o Administrador' : 'Só as demandas que estão comigo'}">
        <span class="chave" aria-hidden="true"></span><span class="filtro-nome">Minhas Demandas</span>
      </button>
    </div>`;
  }

  // Período: demandas com agendamento que cruza o intervalo escolhido (sem data, ficam de fora enquanto o filtro vale)
  const ATALHOS_PERIODO = [['hoje', 'Hoje'], ['semana', 'Esta semana'], ['mes', 'Este mês'], ['prox30', 'Próximos 30 dias']];
  const noPeriodo = (d, p) => !!d.inicio && (!p.ate || d.inicio <= p.ate) && (!p.de || (d.fim || d.inicio) >= p.de);
  function textoPeriodo(p) {
    // no ano corrente, sem o ano: cabe no botão sem mudar a largura dele
    const ano = hojeISO().slice(0, 4);
    if (p.de && p.ate && p.de !== p.ate && p.de.slice(0, 4) === ano && p.ate.slice(0, 4) === ano) return br(p.de).slice(0, 5) + ' a ' + br(p.ate).slice(0, 5);
    if (p.de && p.ate) return p.de === p.ate ? br(p.de) : br(p.de).slice(0, 5) + ' a ' + br(p.ate);
    return p.de ? 'A partir de ' + br(p.de) : 'Até ' + br(p.ate);
  }
  function atalhoPeriodo(v) {
    const hoje = hojeISO(); const d = new Date(hoje + 'T12:00');
    if (v === 'hoje') return { de: hoje, ate: hoje };
    if (v === 'semana') { const seg = somarDias(hoje, -((d.getDay() + 6) % 7)); return { de: seg, ate: somarDias(seg, 6) }; }
    if (v === 'mes') return { de: hoje.slice(0, 8) + '01', ate: somarDias(somarDias(hoje.slice(0, 8) + '01', 32).slice(0, 8) + '01', -1) };
    return { de: hoje, ate: somarDias(hoje, 30) };
  }
  function filtroPeriodo() {
    const p = E.periodo; const aberto = E.menu === 'periodo';
    const n = p ? E.demandas.filter((d) => E.sitAtivas.has(d.situacao) && noPeriodo(d, p)).length : 0;
    return `<div class="menu-ancora filtro filtro-periodo ${p ? 'ativo' : ''} ${aberto ? 'aberto' : ''}">
      <button type="button" class="filtro-btn" data-acao="periodo-pop" aria-haspopup="dialog" aria-expanded="${aberto}" aria-label="Filtrar por período${p ? ': ' + esc(textoPeriodo(p)) : ''}">
        <span class="filtro-ico">${I.agenda}</span>
        <span class="filtro-nome">${p ? esc(textoPeriodo(p)) : 'Período'}</span>
        ${p ? `<span class="filtro-n" title="Demandas no período, na aba escolhida">${n}</span>` : `<span class="filtro-seta">${I.setaBaixo}</span>`}
      </button>
      ${p ? `<button type="button" class="filtro-limpa" data-acao="periodo-limpar" aria-label="Limpar filtro de período" title="Limpar filtro">${I.xP}</button>` : ''}
      ${aberto ? `<div class="dropdown-menu show pop-periodo" role="dialog" aria-label="Período do agendamento">
        <div class="pop-cab"><span>Período do agendamento</span></div>
        <div class="per-atalhos">${ATALHOS_PERIODO.map(([v, r]) => `<button type="button" class="per-atalho" data-acao="periodo-atalho" data-v="${v}">${r}</button>`).join('')}</div>
        <div class="per-datas">
          <div class="campo"><label class="form-label" for="per-de">De</label>${campoData('per-de', p && p.de, E.erros.periodo)}</div>
          <div class="campo"><label class="form-label" for="per-ate">Até</label>${campoData('per-ate', p && p.ate, E.erros.periodo)}</div>
        </div>
        ${E.erros.periodo ? `<span class="erro">${esc(E.erros.periodo)}</span>` : ''}
        <div class="per-pe"><button type="button" class="btn btn-link" data-acao="periodo-limpar">Limpar</button><button type="button" class="btn btn-primary" data-acao="periodo-aplicar">Aplicar</button></div>
      </div>` : ''}
    </div>`;
  }

  // filtro de local: mesma aparência do de responsável, com busca e só os locais que têm demandas
  function filtroLocal() {
    const base = E.demandas.filter((d) => E.sitAtivas.has(d.situacao));
    const n = (l) => base.filter((d) => d.comarca === l).length;
    const usados = [...new Set(E.demandas.map((d) => d.comarca).filter(Boolean))];
    const locais = usados.sort((a, b) => normal(a).localeCompare(normal(b), 'pt-BR'));
    const sel = E.filtroLocal; const aberto = E.menu === 'local';
    const op = (l) => { const q = n(l); const on = sel === l;
      return `<button type="button" role="option" aria-selected="${on}" class="dropdown-item op-local ${on ? 'escolhido' : ''} ${q ? '' : 'zero'}" data-acao="local-escolher" data-v="${esc(l)}" data-busca="${esc(normal(l + ' ' + (CAT.regiao[l] || '')))}">
        <span class="op-nome">${esc(l)}${CAT.regiao[l] ? `<small>${esc(CAT.regiao[l])}</small>` : ''}</span><span class="op-n">${q}</span><span class="op-check" aria-hidden="true">${on ? I.check : ''}</span></button>`; };
    return `<div class="menu-ancora filtro filtro-local ${sel ? 'ativo' : ''} ${aberto ? 'aberto' : ''}">
      <button type="button" class="filtro-btn" data-acao="local-pop" aria-haspopup="listbox" aria-expanded="${aberto}" aria-label="Filtrar por local${sel ? ': ' + esc(sel) : ''}">
        <span class="filtro-ico">${I.local}</span>
        <span class="filtro-nome">${sel ? esc(sel) : 'Local'}</span>
        ${sel ? `<span class="filtro-n" title="Demandas neste local, na aba escolhida">${n(sel)}</span>` : `<span class="filtro-seta">${I.setaBaixo}</span>`}
      </button>
      ${sel ? `<button type="button" class="filtro-limpa" data-acao="local-escolher" data-v="" aria-label="Limpar filtro de local" title="Limpar filtro">${I.xP}</button>` : ''}
      ${aberto ? `<div class="dropdown-menu show pop-local">
        <div class="pop-busca">${I.busca}<input id="f-local-q" class="form-control" type="search" autocomplete="off" placeholder="Buscar comarca, prédio ou região" value="${esc(E.localQ)}" aria-label="Buscar local"></div>
        <div class="pop-rol" role="listbox" aria-label="Local">
          ${locais.map(op).join('')}
          <div class="pop-nada" hidden>Nenhum local com esse nome.</div>
        </div>
        <div class="pop-nota">Só aparecem locais que têm demandas.</div>
      </div>` : ''}
    </div>`;
  }
  function filtrarLocais() {
    const inp = document.getElementById('f-local-q'); if (!inp) return;
    const q = normal(inp.value.trim()); let vis = 0;
    document.querySelectorAll('.pop-local .op-local').forEach((b) => { const ok = !q || b.dataset.busca.includes(q); b.hidden = !ok; if (ok) vis++; });
    const nada = document.querySelector('.pop-local .pop-nada'); if (nada) nada.hidden = vis > 0;
  }

  // ------------------------------------------------------------------ filtros
  function visiveis() {
    const q = normal(E.busca.trim());
    let ls = E.demandas.filter((d) => E.sitAtivas.has(d.situacao));
    if (E.filtroResp) ls = ls.filter((d) => d.responsavel === E.filtroResp);
    if (E.filtroLocal) ls = ls.filter((d) => d.comarca === E.filtroLocal);
    if (E.periodo) ls = ls.filter((d) => noPeriodo(d, E.periodo));
    if (q) {
      ls = ls.filter((d) => normal([d.sei, d.descricao, d.comarca, d.informacoes, num4(d.id), d.ticketPrincipal,
        d.subtickets.map((s) => s.numero + ' ' + s.empresa).join(' ')].join(' ')).includes(q));
    }
    const ordemSit = { nova: 0, acionada: 1, atendimento: 2, pendente: 3, concluida: 4, cancelada: 5 };
    const chave = {
      sei: (d) => d.sei || '',
      dem: (d) => normal(d.comarca),
      ag: (d) => (d.inicio ? d.inicio + (d.hora || '') : ''),
      tk: (d) => d.ticketPrincipal || '',
      st: (d) => ordemSit[d.situacao],
      cx: (d) => complexDe(d)[2],
      resp: (d) => normal(usr(d.responsavel) ? usr(d.responsavel).curto : '')
    }[E.ordCol] || ((d) => d.inicio || '');
    const sinal = E.ordDir === 'desc' ? -1 : 1;
    ls.sort((a, b) => {
      const x = chave(a); const y = chave(b);
      // vazios (sem data, sem ticket, sem responsável) sempre no fim
      if ((x === '' || x == null) !== (y === '' || y == null)) return (x === '' || x == null) ? 1 : -1;
      const c = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR');
      return c * sinal || (b.inicio || '').localeCompare(a.inicio || '') || b.id - a.id;
    });
    return ls;
  }

  // ------------------------------------------------------------------ cabeçalho
  function telaTopo() {
    return `
<header class="topo"><div class="topo-in">
  <button type="button" class="marca" data-acao="inicio" aria-label="DITIC-DSUP, Controle de Mudanças, página inicial">
    <b>DITIC-DSUP</b><span>&nbsp;| <span class="longo">Controle de </span>Mudanças</span>
  </button>
  ${E.carregado ? `<div class="topo-acoes">
    ${E.usuario ? '' : '<div class="sep-v" aria-hidden="true"></div>'}
    ${E.usuario ? `<button type="button" class="btn btn-primary btn-pill btn-nova" data-acao="nova" title="Nova demanda de mudança">${I.mais}<span>Nova demanda</span></button>
    <div class="sep-v" aria-hidden="true"></div>` : ''}
    ${telaConta()}
  </div>` : ''}
</div></header>`;
  }

  function telaConta() {
    // sem login, a Ajuda fica num botão redondo e discreto ao lado de Entrar (com login, no menu da conta)
    if (!E.usuario) return `<button type="button" class="btn btn-icone btn-ajuda" data-acao="ajuda" aria-label="Ajuda" title="Ajuda">${I.ajuda}</button><button type="button" class="btn btn-auth" data-acao="login">${I.usuario}Entrar</button>`;
    const u = usr(E.usuario); if (!u) return '';
    return `<div class="menu-ancora">
      <button type="button" class="conta" data-acao="menu-conta" aria-haspopup="menu" aria-expanded="${E.menu === 'conta'}" aria-label="Conta de ${esc(u.nome)}">
        ${avatar(u.id)}<span class="conta-txt"><b>${esc(u.nome)}</b><small>Controle de Mudanças</small></span>${I.setaBaixo}
      </button>
      ${E.menu === 'conta' ? `<div class="dropdown-menu show" role="menu">
        <div class="dropdown-header menu-cab">${avatar(u.id, 'g')}<span><b>${esc(u.nome)}</b><small>Controle de Mudanças</small></span></div>
        ${ehGestor() ? `        <button type="button" role="menuitem" class="dropdown-item" data-acao="equipe">${svg(16, '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.9-3 3.1-4.6 5.5-4.6s4.6 1.6 5.5 4.6"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M15.5 14.6c2.3-.2 4.2 1.2 5 4"/>', 1.8)}<span style="flex:1">Equipe</span><small class="menu-n">${E.solicitacoes.length ? E.solicitacoes.length + (E.solicitacoes.length === 1 ? ' pedido' : ' pedidos') : ativos().length + (ativos().length === 1 ? ' pessoa' : ' pessoas')}</small></button>
        <button type="button" role="menuitem" class="dropdown-item" data-acao="lixeira">${I.lixo}<span style="flex:1">Lixeira</span><small class="menu-n">${E.lixeira.length}</small></button>
        <button type="button" role="menuitem" class="dropdown-item" data-acao="config">${svg(16, '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', 1.9)}<span style="flex:1">Configuração</span></button>` : ''}
        <button type="button" role="menuitem" class="dropdown-item" data-acao="ajuda">${I.ajuda}<span style="flex:1">Ajuda</span></button>
        <hr class="dropdown-divider">
        <button type="button" role="menuitem" class="dropdown-item perigo" data-acao="sair">${I.sair}Sair da conta</button>
      </div>` : ''}
    </div>`;
  }

  // ------------------------------------------------------------------ lista
  function botoesFolhas(atual, total) {
    const ns = [];
    for (let i = 1; i <= total; i++) {
      if (total <= 7 || i === 1 || i === total || Math.abs(i - atual) <= 1) ns.push(i);
      else if (ns[ns.length - 1] !== '…') ns.push('…');
    }
    return `<nav aria-label="Folhas"><ul class="pagination folhas">
      <li class="page-item ${atual <= 1 ? 'disabled' : ''}"><button type="button" class="page-link" data-acao="folha" data-v="${atual - 1}" ${atual <= 1 ? 'disabled' : ''} aria-label="Folha anterior">${svg(14, '<path d="m15 6-6 6 6 6"/>', 2.2)}</button></li>
      ${ns.map((n) => n === '…' ? '<li class="page-item disabled"><span class="page-link ret">…</span></li>' : `<li class="page-item ${n === atual ? 'active' : ''}"><button type="button" class="page-link" data-acao="folha" data-v="${n}" ${n === atual ? 'aria-current="page"' : ''} aria-label="Folha ${n}">${n}</button></li>`).join('')}
      <li class="page-item ${atual >= total ? 'disabled' : ''}"><button type="button" class="page-link" data-acao="folha" data-v="${atual + 1}" ${atual >= total ? 'disabled' : ''} aria-label="Próxima folha">${svg(14, '<path d="m9 6 6 6-6 6"/>', 2.2)}</button></li>
    </ul></nav>`;
  }

  function telaPainel() {
    const base = E.demandas;
    // 7 dígitos de um subticket: o card da demanda dá lugar ao do subticket, que é exatamente o que se pesquisou
    const achado = subticketExato(E.busca);
    const ls = visiveis().filter((d) => !achado || d !== achado.d);
    const POR_FOLHA = porFolha();
    const total = Math.max(1, Math.ceil(ls.length / POR_FOLHA));
    E.folha = Math.min(Math.max(1, E.folha), total);
    const ini = (E.folha - 1) * POR_FOLHA;
    const folha = ls.slice(ini, ini + POR_FOLHA);
    // todos os locais do catálogo, mais algum que exista só nas demandas
    const filtrando = E.busca || E.filtroResp || E.filtroLocal || E.periodo;
    return `
<main class="painel">
  <h1 class="visually-hidden">Demandas de mudança</h1>
  <div class="titulo-linha">
    <div class="nav sit-abas" role="tablist" aria-label="Filtrar por situação"><span class="sit-cursor" aria-hidden="true"></span>
      ${(() => {
        const atual = abaSit();
        const nAb = base.filter((d) => ABERTAS.includes(d.situacao)).length;
        const aba = (id, nome, n, cor, dica) => `<button type="button" role="tab" class="nav-link sit-aba ${n ? '' : 'vazia'}" data-acao="sit-aba" data-v="${id}" aria-selected="${atual === id}" tabindex="${atual === id ? 0 : -1}" ${cor ? `style="--aba-cor:var(--${cor}-dot);--aba-bg:var(--${cor}-bg);--aba-ink:var(--${cor}-ink)"` : ''} title="${dica}">${cor ? '<span class="aba-dot" aria-hidden="true"></span>' : ''}<span class="aba-nome" data-t="${nome}">${nome}</span><span class="badge aba-n">${n}</span></button>`;
        const st = (x) => aba(x.id, x.nome, base.filter((d) => d.situacao === x.id).length, x.cor, x.dica || 'Mostrar só ' + x.nome.toLowerCase());
        const sep = '<span class="aba-sep" aria-hidden="true"></span>';
        return aba('abertas', 'Em aberto', nAb, '', 'Pendentes, acionadas, em atendimento e para validação')
          + SITUACOES.filter((x) => ABERTAS.includes(x.id)).map(st).join('')
          + '<span class="aba-sep aba-grupo" aria-hidden="true"></span>' + SITUACOES.filter((x) => !ABERTAS.includes(x.id)).map(st).join('')
          + sep + aba('todas', 'Todas', base.length, '', 'Todas as demandas, em aberto e encerradas');
      })()}
    </div>
  </div>

  <div class="filtros" role="search">
    <div class="campo-busca">
      <label for="busca" class="visually-hidden">Pesquisar demandas</label>${I.busca}
      <input id="busca" class="form-control" type="search" autocomplete="off" data-campo="busca" value="${esc(E.busca)}" placeholder="SEI, ticket, local ou palavra-chave">
    </div>
    ${filtroLocal()}
    ${filtroResp()}
    ${filtroPeriodo()}
    ${filtroComigo()}
    ${vistasHtml()}
  </div>

  <section class="lista vista-${E.vista}" aria-label="Demandas">
    <div class="l-cab ${E.vista === 'postits' ? 'l-ord' : 'l-grade'}" role="row">${E.vista === 'postits' ? '<span class="ord-rot">Ordenar por</span>' : ''}
      ${[['sei', 'Expediente', ''], ['dem', 'Local', ''], ['ag', 'Data de Agendamento', ''], ['tk', 'Ticket Principal', 'h-tk'], ['st', 'Status', ''], ['cx', 'Complexidade', 'h-cx'], ['resp', 'Responsável', 'h-resp']].map(([c, t, cls]) => {
        const at = E.ordCol === c;
        const prox = at ? (E.ordDir === 'asc' ? 'decrescente' : 'crescente') : (c === 'ag' ? 'decrescente' : 'crescente');
        return `<span class="h-col ${cls} ${at ? 'ativa' : ''}" role="columnheader" aria-sort="${at ? (E.ordDir === 'asc' ? 'ascending' : 'descending') : 'none'}">
          <button type="button" class="h-ord" data-acao="ordenar" data-v="${c}" aria-label="${t}: ordenar em ordem ${prox}" title="Ordenar em ordem ${prox}">
            <span class="h-txt">${t}</span>
            <span class="seta-ord ${at ? E.ordDir : ''}" aria-hidden="true">${svg(11, '<path d="M12 5v14M6 13l6 6 6-6"/>', 2.4)}</span>
          </button>
        </span>`;
      }).join('')}
    </div>
    <div class="rolagem ${E.vista === 'postits' ? 'postits' : ''}">
      ${achado && E.folha === 1 ? (E.vista === 'postits' ? telaSubPostit : telaSubLinha)(achado) : ''}
      ${folha.length ? folha.map(E.vista === 'postits' ? telaPostit : telaLinha).join('') : achado ? '' : `<div class="vazio-lista">
        <span class="vazio-ico">${svg(26, '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M4 10h16M9 14.5h6"/>', 1.7)}</span>
        <b>Nenhuma demanda por aqui</b>
        <span>Ajuste a pesquisa ou escolha outra situação nas abas acima.</span>
        ${filtrando ? '<button type="button" class="btn btn-sm" data-acao="limpar">Limpar pesquisa e filtros</button>' : E.usuario ? `<button type="button" class="btn btn-sm" data-acao="nova">${I.mais}Nova demanda</button>` : ''}
      </div>`}
    </div>
    <div class="l-pe">
      <span class="esq">
        <span>${achado ? 'Subticket encontrado' + (ls.length ? ' · ' : '') : ''}${ls.length ? `Mostrando ${ini + 1}–${ini + folha.length} de ${ls.length} ${ls.length === 1 ? 'demanda' : 'demandas'}` : achado ? '' : 'Nenhuma demanda'}</span>
        ${filtrando ? '<button type="button" class="link" data-acao="limpar">Limpar pesquisa e filtros</button>' : ''}
        ${flash('pagina')}
      </span>
      ${botoesFolhas(E.folha, total)}
    </div>
  </section>
</main>`;
  }

  function telaLinha(d) {
    const s = sit(d.situacao); const u = usr(d.responsavel);
    return `
<article class="linha-dem l-grade ${vencida(d) ? 'nv-venc' : ''} ${E.destaque === d.id ? 'destaque' + (E._anim.destaque ? ' pulsa' : '') : ''}" data-sit="${esc(d.situacao)}" data-acao="abrir" data-id="${d.id}" tabindex="0" role="button" title="${esc(d.descricao)}" aria-label="Demanda ${esc(d.sei || num4(d.id))}, ${esc(d.comarca)}, ${esc(s.um)}">
  <div class="cel c-sei">
    <span class="sei">${esc(d.sei || 'Fora do SEI')}</span>
    ${d.sei ? `<button type="button" class="mini-copia" data-acao="copiar" data-v="${esc(d.sei)}" aria-label="Copiar expediente ${esc(d.sei)}" title="Copiar número">${I.copiar}</button>` : ''}
  </div>
  ${pontoAviso(d)}
  <div class="cel c-dem"><span class="ico">${I.local}</span><span class="local">${esc(d.comarca || 'Local não informado')}</span></div>
  <div class="cel c-ag">${d.inicio ? `<span class="ico">${I.agenda}</span><span class="c-data ${vencida(d) ? 'vencida' : ''}">${esc(agendaTexto(d))}</span>` : '<span class="c-data vazia">Sem data</span>'}${prazo(d)}</div>
  <div class="cel c-tk">${d.ticketPrincipal ? `<span class="ico">${I.ticket}</span><span class="tk-num">${esc(d.ticketPrincipal)}</span><button type="button" class="mini-copia" data-acao="copiar" data-v="${esc(d.ticketPrincipal)}" aria-label="Copiar o ticket principal ${esc(d.ticketPrincipal)}" title="Copiar número">${I.copiar}</button>` : '<span class="tk-vazio">Sem ticket</span>'}</div>
  <div class="cel c-st"><span class="badge selo">${s.um}</span></div>
  <div class="cel c-cx">${barrasCx(d, true)}</div>
  <div class="cel c-resp">${cargaHtml(d)}</div>
</article>`;
  }

  // visualização em post-its: o mesmo conteúdo da linha, com a descrição à vista
  function telaPostit(d) {
    const s = sit(d.situacao); const u = usr(d.responsavel);
    return `
<article class="postit ${vencida(d) ? 'nv-venc' : ''} ${E.destaque === d.id ? 'destaque' + (E._anim.destaque ? ' pulsa' : '') : ''}" data-sit="${esc(d.situacao)}" data-acao="abrir" data-id="${d.id}" tabindex="0" role="button" aria-label="Demanda ${esc(d.sei || num4(d.id))}, ${esc(d.comarca)}, ${esc(s.um)}">
  <div class="pi-topo">${pontoAviso(d)}<span class="pi-sei">${esc(d.sei || 'Fora do SEI')}</span>${d.sei ? `<button type="button" class="mini-copia" data-acao="copiar" data-v="${esc(d.sei)}" aria-label="Copiar expediente ${esc(d.sei)}" title="Copiar número">${I.copiar}</button>` : ''}${barrasCx(d)}${avatarCarga(d)}</div>
  <h3 class="pi-local">${esc(d.comarca || 'Local não informado')}</h3>
  <p class="pi-desc">${esc(d.descricao || 'Sem descrição.')}</p>
  <div class="pi-pe">
    <div class="pi-linha"><span class="pi-data">${d.inicio ? `${I.agenda}<span class="${vencida(d) ? 'vencida' : ''}">${esc(agendaTexto(d))}</span>` : '<span class="vazia">Sem data</span>'}</span>${prazo(d)}</div>
    <div class="pi-linha"><span class="pi-tk">${d.ticketPrincipal ? `${I.ticket}<span>${esc(d.ticketPrincipal)}</span><button type="button" class="mini-copia" data-acao="copiar" data-v="${esc(d.ticketPrincipal)}" aria-label="Copiar o ticket principal ${esc(d.ticketPrincipal)}" title="Copiar número">${I.copiar}</button>` : '<span class="vazia">Sem ticket</span>'}</span><span class="badge selo">${s.um}</span></div>
  </div>
</article>`;
  }

  // ------------------------------------------------------------------ modal da demanda
  function bloco(titulo, aside, corpo, pe, cls) {
    return `<section class="card bloco ${cls || ''}">
      <header class="card-header bloco-cab"><h3>${titulo}</h3>${aside ? `<span class="bloco-aside">${aside}</span>` : ''}</header>
      <div class="card-body bloco-corpo">${corpo}</div>
      ${pe ? `<div class="card-footer bloco-pe">${pe}</div>` : ''}
    </section>`;
  }

  function telaDetalhe() {
    const d = demanda(E.aberta); if (!d) return '';
    const s = sit(d.situacao); const u = usr(d.responsavel);
    const abas = [['dados', 'Detalhes', ''], ['tickets', 'Tickets', d.subtickets.length], ['hist', 'Histórico', d.historico ? d.historico.length : d.qtdHistorico]];
    return `
<div class="modal d-block det-fundo ${E._anim.det ? 'anim' : ''}" tabindex="-1" data-acao="fundo-modal">
<div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
<section class="modal-content det" data-sit="${esc(d.situacao)}" role="dialog" aria-modal="true" aria-labelledby="det-titulo">
  <header class="modal-header det-cab">
    <div class="det-id">
      <div class="det-l1"><h2 id="det-titulo">${esc(predio(d.comarca) || 'Local não informado')}</h2>${seloStatus(d)}</div>
      <div class="det-l2">
        ${d.sei ? `<span class="mono">${esc(d.sei)}</span><button type="button" class="mini-copia vis" data-acao="copiar" data-v="${esc(d.sei)}" aria-label="Copiar expediente" title="Copiar número">${I.copiar}</button>` : '<span>Fora do SEI</span>'}
        <span class="sep" aria-hidden="true"></span><span class="l2-it ${d.ticketPrincipal ? 'l2-tk' : 'l2-sem'}">${I.ticket}${d.ticketPrincipal ? 'Ticket Principal: ' + esc(d.ticketPrincipal) : 'Sem ticket'}</span>${d.ticketPrincipal ? `<button type="button" class="mini-copia vis" data-acao="copiar" data-v="${esc(d.ticketPrincipal)}" aria-label="Copiar ticket ${esc(d.ticketPrincipal)}" title="Copiar ticket">${I.copiar}</button>` : ''}
        <span class="sep" aria-hidden="true"></span><span class="l2-it">${I.agenda}${d.inicio ? esc(agendaComHora(d)) : 'A agendar'}</span>
        <span class="sep" aria-hidden="true"></span><span class="l2-it" title="Região">${esc(d.regiao || 'Região não identificada')}</span>
        <span class="sep" aria-hidden="true"></span><span class="l2-it">${barrasCx(d, true)}</span>
        <span class="sep" aria-hidden="true"></span><span class="l2-it">${avatarCarga(d, 'xs')}${d.situacao === 'concluida' && !d.responsavel ? 'Setor' + (d.tecnico ? ' · atendida por ' + esc(nomeUsr(d.tecnico)) : '') : u ? esc(u.id === COORD ? 'Administrador' : u.nome) + (u.id === COORD && d.tecnico ? ' · técnico ' + esc(nomeUsr(d.tecnico)) : '') : 'Sem responsável'}</span>
      </div>
    </div>
    <button type="button" class="btn btn-icone" data-acao="fechar-det" aria-label="Fechar">${I.fechar}</button>
  </header>

  <div class="det-barra">
    <nav class="nav nav-underline abas" role="tablist">
      ${abas.map(([id, rot, n]) => `<button type="button" role="tab" class="nav-link" id="aba-${id}" aria-selected="${E.aba === id}" data-acao="aba" data-v="${id}">${rot}${n !== '' ? ` <span class="badge qtd">${n}</span>` : ''}</button>`).join('')}
    </nav>
    ${statusBarra(d)}
  </div>
  <div class="modal-body det-corpo" role="tabpanel" aria-labelledby="aba-${E.aba}">
    ${E.aba === 'dados' ? abaDados(d) : E.aba === 'tickets' ? abaTickets(d) : abaHist(d)}
  </div>

  <footer class="modal-footer det-pe">
    <div class="menu-ancora">
      <button type="button" class="btn btn-link btn-suave" data-acao="menu-mais" aria-haspopup="menu" aria-expanded="${E.menu === 'mais'}">${I.pontos}Mais ações</button>
      ${E.menu === 'mais' ? `<div class="dropdown-menu show cima" role="menu">
        ${E.usuario && ['pendente', 'concluida'].includes(d.situacao) ? `<button type="button" role="menuitem" class="dropdown-item" data-acao="relatorio" data-id="${d.id}">${I.baixar}Gerar relatório de mudança</button>` : ''}
        ${E.usuario ? `<button type="button" role="menuitem" class="dropdown-item" data-acao="acionamento" data-id="${d.id}">${I.texto}Gerar informação de acionamento</button>` : ''}
        <button type="button" role="menuitem" class="dropdown-item" data-acao="copiar-tickets" data-id="${d.id}">${I.copiar}Copiar tickets em texto</button>
        ${ehGestor() && d.situacao !== 'concluida' ? `<hr class="dropdown-divider">
        ${d.situacao !== 'cancelada' ? `<button type="button" role="menuitem" class="dropdown-item perigo" data-acao="cancelar" data-id="${d.id}">${svg(16, '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>', 2)}Cancelar demanda</button>` : ''}
        <button type="button" role="menuitem" class="dropdown-item perigo" data-acao="excluir" data-id="${d.id}">${I.lixo}Excluir demanda</button>` : ''}
      </div>` : ''}
    </div>
    ${flash('det')}
    <span class="esp"></span>
    ${(E.aba === 'dados' && podeEditar(d)) || temSubRasc() ? `<span class="sujo" id="sujo-txt" ${E.sujo || temSubRasc() ? '' : 'hidden'}>Alterações não salvas</span>` : ''}
    <button type="button" class="btn btn-link btn-lg" data-acao="fechar-det">Fechar</button>
    ${E.aba === 'dados' && podeEditar(d) ? `<button type="submit" form="form-dados" id="btn-salvar" class="btn btn-primary btn-lg" ${E.sujo ? '' : 'disabled'}>Salvar alterações</button>`
    : E.aba === 'tickets' && temSubRasc() ? `<button type="button" id="btn-salvar" class="btn btn-primary btn-lg" data-acao="salvar-subs">Salvar alterações</button>` : ''}
  </footer>
</section>
</div>
</div>`;
  }

  // no modal, comarca do interior aparece como prédio; Foro, Tribunal, Palácio etc. ficam como estão
  const RE_PREDIO = /^(foro|tribunal|pal[áa]cio|transporte|garagem|anexo|tj\b)/i;
  function predio(c) { c = String(c || '').trim(); return !c || RE_PREDIO.test(c) ? c : 'Foro da Comarca de ' + c; }
  function cidade(v) { return String(v || '').trim().replace(/^foro da comarca de\s+/i, ''); }
  // o local é escolhido na lista: devolve o nome como está no catálogo, ou '' se o texto não for um local da lista
  function localDaLista(v) { const c = normal(cidade(v)); return CAT.nomes.find((l) => normal(l) === c) || ''; }
  const MSG_LOCAL = 'Escolha a comarca ou o prédio na lista.';
  // ------------------------------------------------------------------ data: digitar (dd/mm/aaaa) ou escolher no calendário
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  function campoData(id, iso, invalido) {
    return `<div class="data-campo"><input id="${id}" data-rascunho data-mask="data" class="form-control" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="dd/mm/aaaa" value="${esc(br(iso || ''))}" ${invalido ? 'aria-invalid="true"' : ''}><button type="button" class="data-btn" data-acao="cal-abrir" data-v="${id}" aria-label="Escolher a data no calendário" title="Escolher no calendário" aria-haspopup="dialog">${I.agenda}</button></div>`;
  }
  // '' quando vazio; null quando o texto não é uma data válida
  function textoISO(t) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(t || '').trim()); if (!m) return null;
    const [dd, mm, aa] = [+m[1], +m[2], +m[3]]; const dt = new Date(aa, mm - 1, dd);
    if (aa < 2000 || aa > 2100 || dt.getMonth() !== mm - 1 || dt.getDate() !== dd) return null;
    return aa + '-' + pad(mm) + '-' + pad(dd);
  }
  function dataISO(id) { const t = val(id); return t ? textoISO(t) : ''; }
  // horário do atendimento (hh:mm, 24 h); a máscara monta os dois-pontos
  function campoHora(id, hora, invalido) {
    return `<div class="data-campo"><input id="${id}" data-rascunho data-mask="hora" class="form-control" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="hh:mm" value="${esc(hora || '')}" ${invalido ? 'aria-invalid="true"' : ''}><span class="hora-ico" aria-hidden="true">${svg(15, '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', 1.9)}</span></div>`;
  }
  // '' quando vazio; null quando inválido
  function horaVal(id) { const t = val(id); if (!t) return ''; const m = /^(\d{2}):(\d{2})$/.exec(t); return m && +m[1] < 24 && +m[2] < 60 ? t : null; }
  function erroDatas(ini, fim) {
    if (ini === null || fim === null) return 'Data inválida. Use o formato dd/mm/aaaa ou escolha no calendário.';
    if (fim && !ini) return 'Informe a data de início antes da data para conclusão.';
    if (ini && fim && fim < ini) return 'A data para conclusão não pode ser antes da data de início.';
    return '';
  }
  let CAL = null;
  function abrirCal(id) {
    const inp = document.getElementById(id); if (!inp) return;
    const par = /-fim$/.test(id) ? document.getElementById(id.replace(/-fim$/, '-ini')) : null;
    const iso = textoISO(inp.value) || (par && textoISO(par.value)) || hojeISO();
    CAL = { id, ano: +iso.slice(0, 4), mes: +iso.slice(5, 7) - 1 };
    desenharCal();
  }
  function fecharCal() { CAL = null; const c = document.getElementById('cal-pop'); if (c) c.remove(); document.querySelectorAll('.data-btn[aria-expanded]').forEach((b) => b.removeAttribute('aria-expanded')); }
  function desenharCal() {
    const velho = document.getElementById('cal-pop');
    if (!CAL) { if (velho) velho.remove(); return; }
    const inp = document.getElementById(CAL.id); if (!inp) { fecharCal(); return; }
    const sel = textoISO(inp.value); const hoje = hojeISO();
    const prim = new Date(CAL.ano, CAL.mes, 1); const ini = prim.getDay(); const nDias = new Date(CAL.ano, CAL.mes + 1, 0).getDate();
    let cel = '';
    const total = Math.ceil((ini + nDias) / 7) * 7;
    for (let i = 0; i < total; i++) {
      const dt = new Date(CAL.ano, CAL.mes, i - ini + 1);
      const iso = dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate());
      const fora = dt.getMonth() !== CAL.mes;
      cel += `<button type="button" class="cal-dia ${fora ? 'fora' : ''} ${iso === hoje ? 'hoje' : ''} ${iso === sel ? 'escolhido' : ''}" data-acao="cal-dia" data-v="${iso}" aria-label="${dt.getDate()} de ${MESES[dt.getMonth()].toLowerCase()} de ${dt.getFullYear()}" ${iso === sel ? 'aria-pressed="true"' : ''}>${dt.getDate()}</button>`;
    }
    const html = `<div class="cal-cab">
        <button type="button" class="cal-nav" data-acao="cal-mes" data-v="-1" aria-label="Mês anterior">${svg(15, '<path d="m15 6-6 6 6 6"/>', 2.2)}</button>
        <span class="cal-tit" aria-live="polite">${MESES[CAL.mes]} ${CAL.ano}</span>
        <button type="button" class="cal-nav" data-acao="cal-mes" data-v="1" aria-label="Próximo mês">${svg(15, '<path d="m9 6 6 6-6 6"/>', 2.2)}</button>
      </div>
      <div class="cal-sem" aria-hidden="true">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="cal-grade">${cel}</div>
      <div class="cal-pe"><button type="button" class="link" data-acao="cal-limpar">Limpar</button><button type="button" class="link" data-acao="cal-hoje">Hoje</button></div>`;
    const c = velho || Object.assign(document.createElement('div'), { id: 'cal-pop', className: 'cal' });
    c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'Calendário');
    c.innerHTML = html; if (!velho) document.body.appendChild(c);
    const btn = inp.parentElement.querySelector('.data-btn'); if (btn) btn.setAttribute('aria-expanded', 'true');
    // posição fixa junto do campo (não é cortado pela rolagem do modal); abre para cima se faltar espaço
    const r = inp.parentElement.getBoundingClientRect(); const w = c.offsetWidth; const h = c.offsetHeight;
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    const top = (r.bottom + 6 + h > window.innerHeight - 8 && r.top - 6 - h > 8) ? r.top - 6 - h : r.bottom + 6;
    c.style.left = left + 'px'; c.style.top = top + 'px';
  }
  function escolherData(iso) {
    const inp = CAL && document.getElementById(CAL.id); if (!inp) return;
    inp.value = iso ? br(iso) : ''; inp.removeAttribute('aria-invalid');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    fecharCal(); inp.focus();
  }

  // campo de local com lista que filtra enquanto digita (substitui o datalist do navegador)
  function combo(id, valor, invalido) {
    return `<div class="combo"><input id="${id}" data-rascunho data-combo class="form-control" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-lista" autocomplete="off" spellcheck="false" value="${esc(valor)}" placeholder="Digite a comarca ou o prédio" ${invalido ? 'aria-invalid="true"' : ''}><span class="combo-seta" aria-hidden="true">${I.setaBaixo}</span><ul class="combo-lista" id="${id}-lista" role="listbox" hidden></ul></div>`;
  }
  function opcoesResp(sel) {
    const atual = usr(sel); const extra = atual && atual.ativo === false ? [atual] : [];
    return `${ativos().concat(extra).map((u) => `<option value="${esc(u.id)}" ${sel === u.id ? 'selected' : ''}>${esc(u.nome)}${u.ativo === false ? ' (excluído)' : ''}</option>`).join('')}<option value="${COORD}" ${sel === COORD ? 'selected' : ''}>Administrador</option>`;
  }


  function abaDados(d) {
    const er = E.erros;
    return `
<form id="form-dados" data-form="dados" novalidate><fieldset class="pilha-blocos" ${podeEditar(d) ? '' : 'disabled'}>
  ${bloco('Expediente', '', `
    <div class="linha-sei">
      <div class="campo">
        <label class="form-label" for="f-sei">Número do SEI</label>
        <input id="f-sei" data-rascunho data-mask="sei" class="form-control mono" inputmode="numeric" value="${esc(d.sei)}" placeholder="8.2026.9745/000000-0" ${er.sei ? 'aria-invalid="true"' : ''}>
        ${er.sei ? `<span class="erro">${esc(er.sei)}</span>` : ''}
      </div>
      <div class="campo">
        <label class="form-label" for="f-local">Comarca ou prédio</label>
        ${combo('f-local', d.comarca, er.local)}
        ${er.local ? `<span class="erro">${esc(er.local)}</span>` : ''}
      </div>
      <div class="campo g-cx">
        <label class="form-label" for="f-cx">Complexidade</label>
        <select id="f-cx" data-rascunho class="form-select sel-g">${opcoesCx(complexDe(d)[0])}</select>
      </div>
    </div>
    <div class="campo">
      <span class="rotulo-l"><label class="form-label" for="f-desc">Descrição</label><span class="cont" id="f-desc-cont">${(d.descricao || '').length}/250</span></span>
      <textarea id="f-desc" data-rascunho data-cont="250" class="form-control txt txt-desc" rows="3" maxlength="250">${esc(d.descricao)}</textarea>
    </div>`)}
  ${bloco('Atendimento', '', `
    <div class="linha-atend-det">
      <div class="campo">
        <label class="form-label" for="f-resp">Responsável</label>
        <select id="f-resp" data-rascunho class="form-select sel-g">${opcoesResp(d.responsavel || COORD)}</select>
      </div>
      <div class="trava-grupo">
        <div class="campo"><label class="form-label" for="f-ini">Data de Início</label>${campoData('f-ini', d.inicio, E.erros.data)}</div>
        <div class="campo"><label class="form-label" for="f-fim">Data para Conclusão <em>(opcional)</em></label>${campoData('f-fim', d.fim, E.erros.data)}</div>
        <div class="campo"><label class="form-label" for="f-hora">Hora</label>${campoHora('f-hora', d.hora, E.erros.hora)}</div>
      </div>
      ${E.erros.data || E.erros.hora ? `<span class="erro campo-info">${esc(E.erros.data || E.erros.hora)}</span>` : ''}
      <div class="campo campo-info">
        <span class="rotulo-l"><label class="form-label" for="f-info">Informações adicionais</label><span class="cont" id="f-info-cont">${(d.informacoes || '').length}/250</span></span>
        <textarea id="f-info" data-rascunho data-cont="250" class="form-control txt txt-info" rows="3" maxlength="250">${esc(d.informacoes || '')}</textarea>
      </div>
    </div>`)}
</fieldset></form>`;
  }

  // quando e por quem o ticket principal foi registrado
  const infoTicket = (d) => d.ticketEm || { data: d.criadaEm, usuario: 'sistema' };
  function blocoTicket(d) {
    const ro = !podeEditar(d); const semAlterar = ro;
    if (ro && !d.ticketPrincipal) return bloco('Ticket Principal', '', '<p class="vazio-bloco">Nenhum ticket principal registrado.</p>');
    if (d.ticketPrincipal && (!E.editTk || semAlterar)) {
      const inf = infoTicket(d);
      return bloco('Ticket Principal', `<span class="badge tag-ok">${I.check}Registrado</span>`, `
        <div class="tk-reg ${E.recemTk ? 'anim' : ''}">
          <span class="tk-reg-ico">${I.check}</span>
          <div class="tk-reg-txt">
            <span class="tk-reg-num mono">${esc(d.ticketPrincipal)}</span>
            <small>Ticket do 4Biz registrado em ${esc(br(inf.data))} por ${esc(nomeUsr(inf.usuario))}</small>
          </div>
          <button type="button" class="btn btn-icone" data-acao="copiar" data-v="${esc(d.ticketPrincipal)}" aria-label="Copiar número do ticket" title="Copiar">${I.copiar}</button>
          ${semAlterar || !['nova', 'acionada'].includes(d.situacao) ? '' : `<button type="button" class="btn btn-icone perigo-h" data-acao="tk-del" aria-label="Remover o ticket principal ${esc(d.ticketPrincipal)}" title="Remover">${I.lixo}</button>`}
          ${semAlterar ? '' : '<button type="button" class="btn btn-outline-secondary" data-acao="tk-alterar">Alterar</button>'}
        </div>`);
    }
    return bloco('Ticket Principal', d.ticketPrincipal ? 'Alterando o número' : '<span class="badge tag-pend">Pendente</span>', `
      ${d.ticketPrincipal ? '' : '<p class="bloco-dica">Abra o ticket principal no 4Biz e registre o número aqui. Depois disso a demanda pode ser marcada como acionada.</p>'}
      <form class="linha-form" data-form="principal" novalidate>
        <label for="t-principal" class="visually-hidden">Número do ticket principal</label>
        <input id="t-principal" data-rascunho class="form-control mono inp-tk" inputmode="numeric" value="${esc(d.ticketPrincipal || '')}" data-mask="ticket" maxlength="7" autocomplete="off" placeholder="Número do ticket, ex.: 1831574" ${E.erros.principal ? 'aria-invalid="true"' : ''}>
        <span class="linha-form-btns">
          ${d.ticketPrincipal ? '<button type="button" class="btn btn-link btn-lg" data-acao="tk-cancelar">Cancelar</button>' : ''}
          <button type="submit" class="btn btn-primary btn-lg">${d.ticketPrincipal ? 'Salvar número' : 'Registrar ticket'}</button>
        </span>
      </form>
      ${E.erros.principal ? `<span class="erro">${esc(E.erros.principal)}</span>` : ''}`);
  }

  // descrição opcional do subticket: linha logo abaixo dele, escondida até clicar no + à esquerda (o - recolhe de novo)
  function linhaDescSub(s, i, fixos, cols) {
    if (!E.subDesc[s.numero]) return '';
    const alt = E.subRasc[s.numero] && 'descricao' in E.subRasc[s.numero];
    // encerrada (ou sem login): só leitura da descrição
    if (fixos) return `<tr class="sub-desc"><td class="td-exp"></td><td colspan="${cols}"><span class="rotulo-l"><span class="form-label">Descrição do subticket ${esc(s.numero)}</span></span><p class="sub-desc-txt">${s.descricao ? esc(s.descricao) : '<span class="vazia">Sem descrição.</span>'}</p></td></tr>`;
    return `<tr class="sub-desc ${alt ? 'sub-alterado' : ''}"><td class="td-exp"></td><td colspan="${cols}">
      <span class="rotulo-l"><label class="form-label" for="sd-${i}">Descrição do subticket ${esc(s.numero)} <em>(opcional)</em></label><span class="cont" id="sd-${i}-cont">${(s.descricao || '').length}/1000</span></span>
      <textarea id="sd-${i}" class="form-control txt txt-sub" rows="2" maxlength="1000" data-cont="1000" data-campo-sub="descricao" data-i="${i}">${esc(s.descricao || '')}</textarea>
    </td></tr>`;
  }

  function abaTickets(d) {
    // em qualquer etapa em aberto dá para incluir, alterar e remover tickets; encerrada fica só para consulta
    const ro = !podeEditar(d); const fixos = ro;
    // um cartão só: a lista sempre à vista; a inclusão abre pelo botão do cabeçalho (já aberta quando não há subticket)
    const abreInc = !ro && (E.incSub ?? !d.subtickets.length);
    // serviço, quantidade e metro editados ficam em rascunho (E.subRasc) até Salvar alterações
    const subs = d.subtickets.map(comRascunho);
    const temMetro = subs.some((s) => usaMetro(s.empresa, s.finalidade));
    const tabela = d.subtickets.length ? `<table class="table tabela">
      <thead><tr><th class="th-exp"><span class="visually-hidden">Descrição</span></th><th>Empresa</th><th>Ticket</th><th>Serviço</th><th class="th-qtd">Qtd.</th>${temMetro ? '<th class="th-qtd">Metro</th>' : ''}<th><span class="visually-hidden">Ações</span></th></tr></thead>
      <tbody>${subs.map((s, i) => {
        // o + abre o subticket para editar (número, serviço, quantidade, metro, descrição) e mostra a lixeira; fechado, só consulta
        const ab = !fixos && !!E.subDesc[s.numero]; const tv = ab ? '' : 'disabled';
        const nr = (E.subRasc[s.numero] || {}).numero;
        return `<tr class="${E.subRasc[s.numero] ? 'sub-alterado' : ''} ${ab ? 'sub-aberto' : ''}">
        <td class="td-exp">${E.subDesc[s.numero]
          ? `<button type="button" class="btn btn-icone" data-acao="sub-desc" data-i="${i}" aria-expanded="true" aria-label="Recolher o subticket ${esc(s.numero)}" title="Recolher">${I.menosP}</button>`
          : `<button type="button" class="btn btn-icone ${s.descricao ? 'tem-desc' : ''}" data-acao="sub-desc" data-i="${i}" aria-expanded="false" aria-label="${fixos ? 'Ver a descrição do' : 'Abrir para editar o'} subticket ${esc(s.numero)}" title="${fixos ? 'Ver descrição' : s.descricao ? 'Editar subticket (tem descrição)' : 'Editar subticket'}">${I.maisP}</button>`}</td>
        <td><span class="badge emp-tag">${esc(s.empresa)}</span></td>
        <td class="mono">${ab ? `<label class="visually-hidden" for="sn-${i}">Número do subticket</label><input id="sn-${i}" class="form-control mono inp-tk-sub" inputmode="numeric" maxlength="7" data-mask="ticket" autocomplete="off" value="${esc(nr || s.numero)}" data-campo-sub="numero" data-i="${i}">` : `<span class="sub-num">${esc(nr || s.numero)}</span>`}<button type="button" class="mini-copia vis" data-acao="copiar" data-v="${esc(s.numero)}" aria-label="Copiar o subticket ${esc(s.numero)}" title="Copiar número">${I.copiar}</button></td>
        <td><label class="visually-hidden" for="sf-${i}">Serviço</label><select id="sf-${i}" class="form-select sel-tab ${s.finalidade ? '' : 'falta'}" data-campo-sub="finalidade" data-i="${i}" ${tv}>${opcoesServ(s.empresa, s.finalidade)}${s.finalidade && !servicosDe(s.empresa).includes(s.finalidade) ? `<option selected>${esc(s.finalidade)}</option>` : ''}</select></td>
        <td class="td-qtd"><label class="visually-hidden" for="sq-${i}">Quantidade</label><input id="sq-${i}" type="number" min="1" max="999" class="form-control inp-qtd ${s.quantidade ? '' : 'falta'}" value="${esc(s.quantidade || '')}" placeholder="—" data-campo-sub="quantidade" data-i="${i}" ${tv}></td>
        ${temMetro ? `<td class="td-qtd">${usaMetro(s.empresa, s.finalidade) ? `<label class="visually-hidden" for="sm-${i}">Metro linear</label><input id="sm-${i}" type="number" min="1" max="9999" step="1" class="form-control inp-qtd" value="${esc(s.metro || '')}" placeholder="—" data-campo-sub="metro" data-i="${i}" ${tv}>` : ''}</td>` : ''}
        <td class="td-acao"><span class="acoes-sub">
          ${!ab ? '' : `<button type="button" class="btn btn-icone perigo-h" data-acao="sub-del" data-i="${i}" aria-label="Remover subticket ${esc(s.numero)}" title="Remover">${I.lixo}</button>`}
        </span></td>
      </tr>${linhaDescSub(s, i, fixos, temMetro ? 6 : 5)}`;
      }).join('')}</tbody></table>` : '<p class="vazio-bloco">Nenhum subticket incluído ainda.</p>';
    return `
${blocoTicket(d)}
${bloco('Subtickets', `${d.subtickets.length ? `<span>${d.subtickets.length + (d.subtickets.length > 1 ? ' subtickets' : ' subticket')}</span>` : ''}${ro ? '' : `<button type="button" class="btn btn-outline-secondary btn-sm btn-inc-sub" data-acao="inc-sub" aria-expanded="${abreInc}" aria-controls="inc-sub">${abreInc ? `${I.menosP}Fechar inclusão` : `${I.mais}Incluir subticket`}</button>`}`, `
  ${ro || !abreInc ? '' : `<div class="bloco-barra" id="inc-sub">
    <form class="add-sub" data-form="sub" novalidate>
      <span class="campo"><label class="form-label" for="n-emp">Empresa</label>
      <select id="n-emp" data-rascunho class="form-select sel-g" ${E.erros.emp ? 'aria-invalid="true"' : ''}><option value="">Escolher empresa…</option>${nomesEmpresas().map((e) => `<option ${E.ultimaEmp === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></span>
      <span class="campo"><label class="form-label" for="n-num">Número do subticket</label>
      <input id="n-num" data-rascunho data-mask="tickets" class="form-control mono" inputmode="numeric" autocomplete="off" placeholder="1831360 / 1831390" ${E.erros.sub ? 'aria-invalid="true"' : ''}></span>
      <span class="campo"><label class="form-label" for="n-fin">Serviço</label>
      <select id="n-fin" data-rascunho class="form-select sel-g" ${E.erros.fin ? 'aria-invalid="true"' : ''}>${opcoesServ(E.ultimaEmp || '', '')}</select></span>
      <span class="campo campo-qtd"><label class="form-label" for="n-qtd">Quantidade</label>
      <input id="n-qtd" data-rascunho type="number" min="1" max="999" class="form-control" value="1" ${E.erros.qtd ? 'aria-invalid="true"' : ''}></span>
      <span class="campo campo-qtd campo-metro"><label class="form-label" for="n-metro">Metro Linear</label>
      <input id="n-metro" data-rascunho type="number" min="1" max="9999" step="1" class="form-control" placeholder="Opc." title="Opcional" disabled ${E.erros.metro ? 'aria-invalid="true"' : ''}></span>
      <button type="submit" class="btn btn-primary btn-lg">${I.mais}Incluir</button>
      <span class="campo campo-sdesc" ${E.ultimaEmp ? '' : 'hidden'}><span class="rotulo-l"><label class="form-label" for="n-sdesc">Descrição <em>(opcional)</em></label><span class="cont" id="n-sdesc-cont">0/1000</span></span>
      <textarea id="n-sdesc" data-rascunho data-cont="1000" class="form-control txt txt-sub" rows="4" maxlength="1000"></textarea></span>
    </form>
    ${E.erros.sub ? `<span class="erro">${esc(E.erros.sub)}</span>` : ''}
  </div>`}
  ${tabela}`, '', 'tabela-bloco')}`;
  }

  function abaHist(d) {
    if (!d.historico) return bloco('Histórico', '', '<p class="vazio-bloco">Carregando o histórico…</p>');
    const ls = [...d.historico].reverse();
    return bloco('Histórico', ls.length + ' registro' + (ls.length > 1 ? 's' : ''), `
${E.usuario ? `<form class="linha-form" data-form="nota" novalidate>
  <label class="visually-hidden" for="h-nota">Registrar andamento</label>
  <input id="h-nota" data-rascunho class="form-control" placeholder="Registrar andamento, ex.: Solicitado ao DMP em 26/10" autocomplete="off">
  <button type="submit" class="btn btn-outline-secondary btn-lg">Registrar</button>
</form>` : ''}
<ol class="linha-tempo">
  ${ls.map((h, i) => `<li class="${i === 0 ? 'ultimo' : ''}"><span class="ponto" aria-hidden="true"></span><div class="conteudo"><p>${esc(h.texto)}</p><small>${esc(nomeUsr(h.usuario))} · ${esc(brHora(h.data))}</small></div></li>`).join('')}
</ol>`);
  }

  // ------------------------------------------------------------------ outros modais
  function telaModal() {
    if (!E.modal) return '';
    const m = { nova: modalNova, sobre: modalSobre, ajuda: modalAjuda, confirmar: modalConfirmar, login: modalLogin, equipe: modalEquipe, acionamento: modalAcionamento, lixeira: modalLixeira, senha: modalSenha, config: modalConfig, subticket: modalSubticket }[E.modal];
    // a confirmação da Configuração abre por cima dela; ao voltar, a Configuração não repete a animação
    const camada = (fn, cls, anim) => `<div class="modal d-block modal-camada ${cls} ${anim ? 'anim' : ''}" tabindex="-1" data-acao="fundo-modal"><div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">${fn ? fn() : ''}</div></div>`;
    const voltou = E.modal === 'config' && E._k && E._k.modal === 'confirmar';
    return (E.modal === 'confirmar' && E.cfg ? camada(modalConfig, '', false) : '') + camada(m, E.modal === 'confirmar' ? 'modal-topo' : '', E._anim.modal && !voltou);
  }

  function modalNova() {
    const er = E.erros; const v = E.modalDados || {};
    const resp = v.responsavel || ''; // nenhum técnico pré-selecionado; o administrador não recebe demanda nova
    const suc = v.sucesso ? demanda(v.sucesso) : null;
    return `
<form class="modal-content modal-n" role="dialog" aria-modal="true" aria-labelledby="mn-tit" data-form="nova" novalidate>
  <div class="camada ${suc ? 'oculta' : ''}">
    <header class="modal-header"><div><h2 class="modal-title" id="mn-tit">Nova Demanda</h2><p>Dados do expediente SEI e de quem vai atender.</p></div>
      <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
    <div class="modal-body corpo-blocos">
      ${bloco('Informações Iniciais', '', `
        <div class="grade-ini">
          <div class="campo">
            <span class="rotulo-l"><label class="form-label" for="n-sei">Número do SEI</label><label class="check check-mini"><input id="n-semsei" data-rascunho type="checkbox" ${v.semSei ? 'checked' : ''} data-acao="sem-sei"><span>Fora do SEI</span></label></span>
            <input id="n-sei" data-rascunho data-mask="sei" class="form-control mono" inputmode="numeric" value="${esc(v.sei || '')}" placeholder="8.2026.9745/000000-0" ${er.sei ? 'aria-invalid="true"' : ''} ${v.semSei ? 'disabled' : ''} autocomplete="off">
            ${er.sei ? `<span class="erro">${esc(er.sei)}</span>` : ''}
          </div>
          <div class="campo">
            <label class="form-label" for="n-local">Comarca ou prédio</label>
            ${combo('n-local', v.comarca || '', er.local)}
            ${er.local ? `<span class="erro">${esc(er.local)}</span>` : ''}
          </div>
          <div class="campo g-cx">
            <label class="form-label" for="n-cx">Complexidade</label>
            <select id="n-cx" data-rascunho class="form-select sel-g">${opcoesCx(v.complexidade || 'normal')}</select>
          </div>
          <div class="campo"><label class="form-label" for="n-ini">Data de Início</label>${campoData('n-ini', v.inicio, er.data)}</div>
          <div class="campo"><label class="form-label" for="n-fim">Data para Conclusão <em>(opcional)</em></label>${campoData('n-fim', v.fim, er.data && v.fim !== '')}</div>
          <div class="campo"><label class="form-label" for="n-hora">Hora</label>${campoHora('n-hora', v.hora, er.hora)}</div>
        </div>
        ${er.data || er.hora ? `<span class="erro">${esc(er.data || er.hora)}</span>` : '<p class="dica-datas">Sem a data para conclusão, o atendimento é de um dia só. Datas e horário podem ser definidos depois. Data já passada registra uma demanda antiga.</p>'}
        <div class="campo">
          <span class="rotulo-l"><label class="form-label" for="n-desc">Descrição</label><span class="cont" id="n-desc-cont">${(v.descricao || '').length}/250</span></span>
          <textarea id="n-desc" data-rascunho data-cont="250" class="form-control txt txt-desc" rows="4" maxlength="250" ${er.desc ? 'aria-invalid="true"' : ''}>${esc(v.descricao || '')}</textarea>
          ${er.desc ? `<span class="erro">${esc(er.desc)}</span>` : ''}
        </div>`)}
      ${bloco('Atribuição da Demanda', '', `
        <fieldset class="campo resp-campo">
          <legend class="rotulo">Responsável</legend>
          <div class="grade-resp" role="radiogroup" ${er.resp ? 'aria-invalid="true"' : ''}>
            ${ativos().map((u) => `<label class="tile-resp"><input type="radio" name="n-resp" value="${esc(u.id)}" ${resp === u.id ? 'checked' : ''}>${avatar(u.id, 'sm')}<span>${esc(u.curto)}</span></label>`).join('')}
          </div>
          ${er.resp ? `<span class="erro">${esc(er.resp)}</span>` : ''}
        </fieldset>`)}
    </div>
    <footer class="modal-footer">
      ${flash('nova')}<span class="esp"></span>
      <button type="button" class="btn btn-link btn-lg" data-acao="fechar-modal">Cancelar</button>
      <button type="submit" class="btn btn-primary btn-lg">Incluir demanda</button>
    </footer>
  </div>
  ${suc ? telaSucesso(suc) : ''}
</form>`;
  }

  // confirmação da inclusão, no mesmo desenho do Acervo
  function telaSucesso(d) {
    const u = usr(d.responsavel);
    return `
<div class="sucesso ${E._anim.suc ? 'anim' : ''}" role="status">
  <span class="suc-ico">${I.checkG}</span>
  <h2 class="suc-tit">Demanda Incluída com Sucesso</h2>
  <p class="suc-desc">${esc(predio(d.comarca))}${u ? ' · ' + esc(atribuidaA(u.id)) : ''}</p>
  ${E.modalDados.atencao ? `<p class="suc-nota">${esc(E.modalDados.atencao)}</p>` : ''}
  ${d.inicio && (d.fim || d.inicio) < hojeISO() ? '<p class="suc-nota">A data já passou: a demanda fica Pendente até receber o ticket principal e um subticket, e então vai para Para Validação.</p>' : ''}
  <div class="suc-campo">
    <span class="suc-rot">${d.sei ? 'Expediente SEI' : 'Número da demanda'}</span>
    <div class="suc-valor"><span class="mono">${esc(d.sei || num4(d.id))}</span><button type="button" class="btn btn-outline-secondary btn-sm" data-acao="copiar" data-v="${esc(d.sei || num4(d.id))}">Copiar</button></div>
  </div>
  <div class="suc-flash">${flash('suc')}</div>
  <div class="suc-btns">
    <button type="button" class="btn btn-link btn-lg" data-acao="incluir-outra">Incluir outra</button>
    <button type="button" class="btn btn-outline-secondary btn-lg" data-acao="abrir-nova" data-id="${d.id}">Abrir demanda</button>
    <button type="button" class="btn btn-primary btn-lg" data-acao="fechar-modal">${I.check}Concluir</button>
  </div>
</div>`;
  }

  // Ajuda: o que o sistema faz, as etapas (cores), o fluxo com fluxograma, os avisos e como proceder nos casos comuns
  function fluxograma() {
    // 5 etapas em linha (112 × 48, 48 de intervalo); setas numeradas 1–4 para a frente; 5 e 6 voltam por baixo; 7 cancela
    const nos = [['nova', 'Pendente'], ['acionada', 'Acionada'], ['atendimento', 'Em Atendimento'], ['pendente', 'Para Validação'], ['concluida', 'Concluída']];
    const cor = { nova: ['#FFFFFF', '#C9D0D8', 'var(--nova-ink)'], acionada: ['var(--acio-bg)', 'var(--acio-dot)', 'var(--acio-ink)'], atendimento: ['var(--aten-bg)', 'var(--aten-dot)', 'var(--aten-ink)'], pendente: ['var(--pend-bg)', 'var(--pend-dot)', 'var(--pend-ink)'], concluida: ['var(--conc-bg)', 'var(--conc-dot)', 'var(--conc-ink)'], cancelada: ['var(--canc-bg)', 'var(--canc-dot)', 'var(--canc-ink)'] };
    const no = (x, y, id, rot) => `<rect x="${x}" y="${y}" width="112" height="48" rx="10" style="fill:${cor[id][0]};stroke:${cor[id][1]}" stroke-width="1.5"/><text x="${x + 56}" y="${y + 29}" text-anchor="middle" style="fill:${cor[id][2]}" class="fx-rot">${rot}</text>`;
    const num = (x, y, n) => `<circle cx="${x}" cy="${y}" r="10" class="fx-num"/><text x="${x}" y="${y + 4}" text-anchor="middle" class="fx-num-t">${n}</text>`;
    let s = nos.map(([id, rot], i) => no(i * 160, 20, id, rot)).join('');
    for (let i = 0; i < 4; i++) s += `<path d="M${i * 160 + 114} 44 H${i * 160 + 156}" class="fx-seta" marker-end="url(#fx-ponta)"/>` + num(i * 160 + 136, 44, i + 1);
    s += `<path d="M200 70 C200 116 72 116 72 74" class="fx-seta fx-volta" marker-end="url(#fx-ponta)"/>` + num(136, 104, 5);
    s += `<path d="M536 70 C536 146 232 146 232 74" class="fx-seta fx-volta" marker-end="url(#fx-ponta)"/>` + num(384, 127, 6);
    s += `<path d="M56 162 H536" class="fx-chave"/><path d="M56 156 V162 M216 156 V162 M376 156 V162 M536 156 V162" class="fx-chave"/><path d="M296 162 V188" class="fx-seta fx-canc" marker-end="url(#fx-ponta)"/>` + num(296, 176, 7) + no(240, 192, 'cancelada', 'Cancelada');
    return `<svg class="aj-fx" viewBox="-2 0 756 244" role="img" aria-label="Fluxograma: Pendente, Acionada, Em Atendimento, Para Validação e Concluída; Acionada pode voltar para Pendente; com as datas remarcadas, Em Atendimento e Para Validação voltam para Acionada ou Em Atendimento; das etapas em aberto, o administrador pode cancelar">
      <defs><marker id="fx-ponta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="fx-ponta"/></marker></defs>${s}</svg>`;
  }
  function modalAjuda() {
    const selo = (id) => `<span class="aj-st" data-sit="${id}"><span class="badge selo">${id === 'cancelada' ? I.cadeadoP : ''}${esc(sit(id).um)}</span></span>`;
    const etapas = [
      ['nova', 'Branco, com a faixa cinza', 'Demanda apenas incluída no sistema, ainda sem registros de tickets. Fica com o técnico escolhido na inclusão. Se a Data de Início chegar com o ticket principal e os subtickets registrados, passa automaticamente para Em Atendimento. Se o prazo do agendamento chegar sem os tickets registrados, a demanda consta como vencida (bolinha vermelha e data em vermelho). Depois de incluir os tickets necessários para o acionamento das empresas, o usuário clica em Marcar como Acionada e o status muda de Pendente para Acionada.', 'Marcar como Acionada (amarelo)'],
      ['acionada', 'Amarelo', 'As empresas já foram acionadas para o atendimento da demanda, conforme o agendamento. Exige o ticket principal e a Data de Início (agendamento) para constar neste status.', 'Voltar para Pendente (branco)'],
      ['atendimento', 'Azul', 'Indica que a demanda chegou na Data de Início (agendamento) e que as empresas estão executando o serviço conforme as descrições nos tickets. Não é necessário mudar o status manualmente: a demanda passa de Acionada para Em Atendimento automaticamente quando chega a Data de Início.', 'Nenhum (a etapa muda automaticamente)'],
      ['pendente', 'Laranja', 'O status muda automaticamente de Em Atendimento para Para Validação no dia seguinte ao fim da Data para Conclusão: falta conferir se ainda existem pendências a resolver ou se a demanda pode avançar para Concluída, após os relatórios e as validações. Depois da validação, o usuário muda o status para Concluída manualmente.', 'Concluir demanda (verde)'],
      ['concluida', 'Verde', 'Demanda encerrada. Passa a ficar com o Setor. Somente leitura; o relatório continua disponível.', 'Nenhum'],
      ['cancelada', 'Cinza, com o selo vermelho', 'Encerrada sem atendimento, pelo administrador. Somente leitura.', 'Nenhum']
    ];
    const passos = [
      ['Marcar como Acionada', 'manualmente, por quem entrou, com o ticket principal registrado (sem ele o botão fica esmaecido); a janela de confirmação pede a Data de Início e, se houver, a Data para Conclusão e a hora.'],
      ['Em Atendimento', 'automático, na Data de Início (também direto de Pendente, se o ticket principal e os subtickets já estiverem registrados).'],
      ['Para Validação', 'automático, um dia depois da Data para Conclusão.'],
      ['Concluir demanda', 'manualmente, com confirmação; a demanda passa para o Setor.'],
      ['Voltar para Pendente', 'manualmente, só a partir de Acionada, com confirmação; tickets e datas continuam. Remover o ticket principal de uma Acionada também a leva de volta para Pendente.'],
      ['Datas remarcadas', 'em Em Atendimento ou Para Validação: início no futuro volta para Acionada; período em curso vai para Em Atendimento.'],
      ['Cancelar demanda', 'só o administrador, em Mais ações, de qualquer etapa em aberto.']
    ];
    const casos = [
      ['Preciso mudar as datas', 'No card, aba Detalhes, bloco Atendimento: troque a Data de Início, a Data para Conclusão ou a hora e clique em Salvar alterações. Em Pendente e Acionada só as datas mudam (Acionada não aceita início no passado). Em Em Atendimento e Para Validação a etapa acompanha as datas novas: início no futuro volta para Acionada, período em curso fica em Em Atendimento e período ainda no passado continua em Para Validação. O responsável não muda e o histórico registra a remarcação.'],
      ['A demanda está Para Validação, mas precisa de novo acionamento', 'Não conclua. Remarque o atendimento: em Detalhes, ponha a nova Data de Início (no futuro) e, se houver, a nova Data para Conclusão, e salve. A demanda volta para Acionada, com os mesmos tickets. Se a empresa abriu tickets novos, inclua-os na aba Tickets. Use Mais ações > Gerar informação de acionamento para avisar o novo agendamento.'],
      ['Acionei por engano', 'Em Acionada, clique em Voltar para Pendente (à direita das abas) e confirme. Tickets e datas continuam.'],
      ['Passar a demanda para outra pessoa', 'Em Detalhes, troque o Responsável e salve. A pessoa recebe a bolinha azul até abrir o card.'],
      ['Incluir tickets', 'Na aba Tickets: o ticket principal (7 dígitos) e os subtickets por empresa, com o serviço e a quantidade. Vários números no mesmo campo, separados por /. Subticket repetido em outra demanda é recusado; ao escolher a empresa abre a descrição opcional. Para mudar um subticket (número, serviço, quantidade, descrição) ou removê-lo, clique no + à esquerda dele e depois em Salvar alterações. O ticket principal pode ser alterado ou, em Pendente e Acionada, removido pela lixeira.'],
      ['Gerar o relatório ou a informação de acionamento', 'No card, Mais ações. O relatório aparece em Para Validação e em Concluída; confira os campos (inclusive os checks de custo da WECOM e da Infraestrutura) antes de baixar o PDF. Copiar tickets em texto leva só os tickets cadastrados.'],
      ['Cancelar ou excluir', 'Só o administrador, em Mais ações. Cancelar encerra a demanda e a mantém na lista; excluir a leva para a Lixeira, de onde ela pode ser restaurada. Concluída não se cancela nem se exclui.']
    ];
    const indice = [['sistema', 'O sistema'], ['etapas', 'Etapas e cores'], ['fluxo', 'Fluxo'], ['avisos', 'Avisos'], ['casos', 'Como fazer'], ['perfis', 'Quem pode o quê']];
    return `
<div class="modal-content modal-m sobre-sis ajuda" role="dialog" aria-modal="true" aria-labelledby="aj-tit">
  <header class="modal-header"><div><h2 class="modal-title" id="aj-tit">Ajuda</h2><p>Como funciona o Controle de Demandas de Mudanças.</p></div>
    <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body">
    <nav class="aj-indice" aria-label="Assuntos">${indice.map(([id, rot]) => `<button type="button" class="aj-chip" data-acao="aj-ir" data-v="${id}">${rot}</button>`).join('')}</nav>
    <section class="aj-sec" id="aj-sistema"><h3>O sistema</h3>
      <p>Registra e acompanha as demandas de mudança de equipamentos de informática do DITIC-DSUP. As demandas recebidas pelo departamento via expediente SEI, com as informações de local, data e horário do atendimento solicitado, são inseridas no sistema; assim, o responsável pelo atendimento pode incluir nos cards das demandas os tickets criados para que as empresas (CDS, WECOM, Selbetti, CADI) atendam o serviço. O sistema também organiza o ciclo de vida da demanda, da criação até a conclusão, e tudo fica registrado no histórico. Com ele também saem a informação de acionamento e o Relatório de Execução de Mudança em PDF, com o custo calculado, facilitando o dia a dia da equipe, que ganha uma ferramenta robusta de trabalho, potencializando os resultados e mitigando erros.</p>
      <p>Além disso, é possível visualizar o quadro completo: as novas demandas, as acionadas aguardando o início do atendimento por parte das empresas, as que estão em atendimento no dia da consulta e as que aguardam a validação da equipe técnica (que verifica se o serviço foi plenamente executado pelas empresas contratadas e se ainda cabem novos acionamentos pontuais; se tudo foi executado conforme o solicitado, o técnico pode concluir a demanda).</p>
      <p>A lista mostra as demandas em linhas ou em post-its; as abas no alto separam as etapas e os filtros buscam por SEI, ticket, local, responsável e período. Clique em uma demanda para abrir o card.</p></section>
    <section class="aj-sec" id="aj-etapas"><h3>Etapas e cores</h3>
      <p>A cor é a mesma em todo o sistema: na faixa da linha, no post-it, no cabeçalho do card e no selo ao lado do nome do foro.</p>
      <div class="aj-tab-wrap"><table class="aj-tab"><thead><tr><th>Etapa</th><th>Cor</th><th>O que significa</th><th>Botão no card</th></tr></thead><tbody>
        ${etapas.map(([id, c, o, b]) => `<tr><td>${selo(id)}</td><td>${c}</td><td>${o}</td><td>${b}</td></tr>`).join('')}
      </tbody></table></div></section>
    <section class="aj-sec" id="aj-fluxo"><h3>Fluxo de uma demanda</h3>
      <p>Do registro à conclusão: duas etapas mudam manualmente e duas automaticamente, pelas datas. A mudança automática não troca o responsável.</p>
      ${fluxograma()}
      <ol class="aj-passos">${passos.map(([t, x], i) => `<li><span class="aj-n">${i + 1}</span><span><b>${t}</b>: ${x}</span></li>`).join('')}</ol></section>
    <section class="aj-sec" id="aj-avisos"><h3>Avisos</h3>
      <ul class="aj-lista">
        <li><span class="aj-bola azul"></span><span><b>Bolinha azul</b>: há novidade em uma demanda sua (chegou, retornou ou mudou de etapa). Some quando você abre o card.</span></li>
        <li><span class="aj-bola verm"></span><span><b>Bolinha vermelha e data em vermelho</b>: a Data de Início chegou e a demanda ainda está Pendente. Acione ou remarque.</span></li>
        <li><span class="aj-bola cinza"></span><span>As bolinhas só aparecem com login e só nas demandas de quem entrou; a data em vermelho aparece para todos.</span></li>
      </ul></section>
    <section class="aj-sec" id="aj-casos"><h3>Como fazer</h3>
      ${casos.map(([t, x]) => `<div class="aj-caso"><h4>${t}</h4><p>${x}</p></div>`).join('')}</section>
    <section class="aj-sec" id="aj-perfis"><h3>Quem pode o quê</h3>
      <ul class="aj-lista simples">
        <li><b>Sem login</b>: consulta a lista, os cards e o histórico (sem custos nem dados das contas).</li>
        <li><b>Técnico</b>: inclui demandas e faz tudo nelas (datas, tickets, acionamento, conclusão, relatórios).</li>
        <li><b>Administrador</b>: tudo o que o técnico faz, e também cancela, exclui, restaura da Lixeira, aprova pedidos de acesso e mantém a Equipe e a Configuração de valores.</li>
      </ul></section>
  </div>
  <footer class="modal-footer"><span class="esp"></span><button type="button" class="btn btn-primary btn-lg" data-acao="fechar-modal">Fechar</button></footer>
</div>`;
  }

  // revisões do sistema, da mais nova (a vigente) para a mais antiga; a vigente é a do pom.xml
  const REVISOES = [
    ['1.8.0', '11/12/2026', ['Marcar como Acionada e Voltar para Pendente com janela de confirmação; ao acionar, a janela pede a Data de Início, a Data para Conclusão e a hora.', 'Ticket principal pode ser removido pela lixeira (em Pendente e Acionada; a Acionada volta para Pendente).', 'Ajuda também sem login, no botão ao lado de Entrar.', 'Número do ticket na fonte do texto; Cancelada em branco na lista e nos post-its.', 'Ajuda no menu da conta: o sistema, as etapas, o fluxograma e como proceder nos casos comuns.', 'Bolinhas das pessoas com as iniciais centralizadas e cores da mesma família das etapas; número do SEI na fonte do texto.', 'Copiar tickets em texto só com os tickets cadastrados.', 'Post-it: copiar o número do SEI ao passar o mouse, como na lista.', 'Marcar como Acionada esmaecido enquanto não houver ticket principal; botão da etapa centrado na barra das abas do card.', 'Alturas numa escala só: 36 px (controles e cabeçalhos de tabela), 48 px (faixas e linhas), 64 px (topo) e 96 px (cabeçalho dos modais); Configuração com a medida do card.', 'Descrição do subticket já na inclusão, aberta ao escolher a empresa.', 'Sessão encerrada só depois de 8 horas sem uso (antes, 1 hora).', 'Cabeçalho do card com o fundo suave (45%) e a linha na cor do status.', 'Lista com fundo quase branco e SEI das linhas sem moldura; textos das confirmações em menos linhas.', 'Coluna Ticket Principal na lista; copiar o SEI e o ticket principal com o cursor sobre o número (linhas e post-its).', 'Subticket: o + abre para editar o número, o serviço, a quantidade e a descrição, e mostra a lixeira; fechado, só consulta, com o copiar do número.', 'Cabeçalho do card: Ticket Principal: número.', 'Relatório: check para somar os custos dos serviços da WECOM (desmarcado, com a frase de que não estão no valor global) e serviços realizados distribuídos na largura.', 'Modais com as mesmas medidas: cabeçalho de 96 px, faixas de 48 px e 24 px de margem e entre as caixas.', 'Lista de revisões nas Informações do Sistema.']],
    ['1.7.0', '27/11/2026', ['Bolinhas de aviso só nas demandas de quem entrou; o aviso some quando o próprio responsável abre o card.', 'Selo do status ao lado do nome do foro e botão da etapa à direita das abas.', 'Sessão encerrada depois de 1 hora sem uso.']],
    ['1.6.0', '26/11/2026', ['Complexidade da demanda (Baixa, Normal ou Alta).', 'Datas remarcáveis em Em Atendimento e Para Validação, com o status acompanhando.', 'Card, Nova Demanda e Equipe com a mesma medida; descrição do subticket com até 1000 caracteres.', 'Topo de 64 px, rodapé dos modais de 56 px e bolinhas de aviso dentro do post-it.']],
    ['1.5.0', '23/11/2026', ['"Nova" passa a se chamar "Pendente"; Acionada pode voltar para Pendente.', 'Descrição opcional nos subtickets; Informações adicionais com 250 caracteres.', 'Relatório e card arrastáveis pelo cabeçalho.']],
    ['1.4.0', '17/11/2026', ['Administrador único; contas novas sempre de técnico.', 'Exclusão de técnicos com transferência das demandas em aberto.', 'Copiar funcionando pelo endereço da rede.']],
    ['1.3.0', '16/11/2026', ['Filtros estáveis: pesquisa, Local, Responsável, Período e Minhas Demandas.', 'Tickets e subtickets com 7 dígitos.', 'Instalação no servidor: iniciar.bat, backup.bat e configuração fora do .jar.']],
    ['1.2.0', '12/11/2026', ['Telas ligadas ao servidor e ao banco de dados MySQL.', 'Login com senha pessoal, consulta sem login, Equipe, pedidos de acesso e lixeira.', 'Status automáticos rodando no servidor.']],
    ['1.1.0', '11/11/2026', ['Custo do relatório e Configuração de Valores.', 'Revisão das regras de negócio e do texto do relatório.', 'Filtros, abas e barra do topo reorganizados.']],
    ['1.0.0', '09/11/2026', ['Primeira versão: lista e post-its das demandas, card com tickets e histórico, Relatório de Execução de Mudança em PDF e informação de acionamento.']]
  ];
  const mesAno = (dt) => MESES[Number(dt.slice(3, 5)) - 1] + '/' + dt.slice(6);
  function modalSobre() {
    const [ver, dt] = REVISOES[0];
    if (E.sobreRev) return `
<div class="modal-content modal-m sobre-sis" role="dialog" aria-modal="true" aria-labelledby="ms-tit" ${E.sobreAlt ? `style="height: min(${E.sobreAlt}px, 100%)"` : ''}>
  <header class="modal-header"><div><h2 class="modal-title" id="ms-tit">Revisões do Sistema</h2><p>Da vigente para a primeira versão.</p></div>
    <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body">
    <ol class="revisoes">${REVISOES.map(([v, d, itens], i) => `
      <li class="rev ${i ? '' : 'vigente'}"><div class="rev-cab"><span class="rev-num">${esc(v)}</span><span class="rev-data">${esc(d)}</span>${i ? '' : '<span class="rev-selo">Vigente</span>'}</div>
        <ul>${itens.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></li>`).join('')}
    </ol>
  </div>
  <footer class="modal-footer"><button type="button" class="btn btn-link btn-lg" data-acao="sobre-rev">Voltar</button><span class="esp"></span><button type="button" class="btn btn-primary btn-lg" data-acao="fechar-modal">Fechar</button></footer>
</div>`;
    return `
<div class="modal-content modal-m sobre-sis" role="dialog" aria-modal="true" aria-labelledby="ms-tit" ${E.sobreAlt ? `style="height: min(${E.sobreAlt}px, 100%)"` : ''}>
  <header class="modal-header"><h2 class="modal-title" id="ms-tit">Informações do Sistema</h2>
    <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body">
    <div class="sobre-id">
      <p class="sobre-nome">Controle de Demandas de Mudanças · DITIC-DSUP</p>
      <p class="sobre-ver">Versão do Sistema: <button type="button" class="link-rev" data-acao="sobre-rev" title="Ver todas as revisões">${esc(ver)} · ${esc(mesAno(dt))}</button></p>
    </div>
    <div class="termos">
      <h3>Termos de Uso e Propriedade Técnica</h3>
      <p><strong>Autoria e Propriedade</strong><br>Este software foi desenvolvido por Marcelo Luis da Silva Diehl para uso exclusivo do Departamento de Suporte (DSUP) da Direção de Tecnologia da Informação e Comunicação (DITIC) do Tribunal de Justiça do Rio Grande do Sul (TJRS). A propriedade intelectual do código-fonte pertence ao autor, sendo o direito de uso cedido integralmente ao Tribunal de Justiça do Rio Grande do Sul (TJRS) para fins institucionais.</p>
      <p><strong>Limites de Uso e Distribuição</strong><br>Ambiente Restrito: O uso desta aplicação é restrito à rede privada e aos servidores autorizados pelo DITIC-DSUP. É expressamente proibida a hospedagem ou execução em servidores externos não homologados pelo departamento, exceto manutenção em repositório de versionamento do autor do projeto mediante ocultação de dados sensíveis ou confidenciais.</p>
      <p><strong>Finalidade</strong><br>A ferramenta destina-se exclusivamente ao registro, acompanhamento e documentação das demandas de mudança de equipamentos de informática do setor.</p>
      <p><strong>Modificações e Manutenção (Código Aberto Setorial)</strong><br>É permitida a leitura, cópia e modificação do código-fonte por outros membros e colaboradores técnicos do departamento, visando a continuidade, correção de bugs e evolução das funcionalidades.</p>
      <p>Toda e qualquer modificação derivada deve manter os créditos do autor original e ser devidamente documentada no histórico de versionamento interno.</p>
      <p><strong>Isenção de Responsabilidade</strong><br>O software é fornecido "no estado em que se encontra" (as is). O autor não se responsabiliza por resultados derivados de entradas de dados incorretas ou por usos que firam as políticas de segurança da informação do TJRS. Todos os dados de entrada e de saída do programa deverão ser conferidos pelo usuário.</p>
    </div>
  </div>
  <footer class="modal-footer">${flash('sobre')}<span class="esp"></span><button type="button" class="btn btn-primary btn-lg" data-acao="fechar-modal">Fechar</button></footer>
</div>`;
  }

  // ------------------------------------------------------------------ entrada, primeiro acesso e pedido de acesso
  // Sem login, a lista e os cards ficam abertos só para consulta; para alterar, a pessoa entra pelo botão Entrar.
  function modalLogin() {
    const v = E.modalDados || {};
    if (v.pedir) return modalPedido(v);
    return `
<form class="modal-content modal-p login" role="dialog" aria-modal="true" aria-labelledby="ml-tit" data-form="login" novalidate>
  <button type="button" class="btn btn-icone fechar-canto" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button>
  <div class="login-cab">
    <span class="cadeado">${I.cadeado}</span>
    <h2 id="ml-tit">Entrar no Controle de Mudanças</h2>
    <p>${v.motivo ? esc(v.motivo) : 'Entre com o usuário e senha cadastrados.'}</p>
  </div>
  <div class="campo">
    <label class="form-label" for="l-usr">Usuário da rede</label>
    <span class="com-ico">${I.usuarioP}<input id="l-usr" data-rascunho class="form-control" placeholder="Usuário da rede" autocomplete="username" autocapitalize="none" spellcheck="false" value="${esc(v.usr || '')}" ${E.erros.login ? 'aria-invalid="true"' : ''}></span>
  </div>
  <div class="campo">
    <label class="form-label" for="l-sen">Senha</label>
    <span class="com-ico">${I.cadeadoP}<input id="l-sen" data-rascunho class="form-control" type="password" autocomplete="current-password" ${E.erros.login ? 'aria-invalid="true"' : ''}><button type="button" class="olho" data-acao="ver-senha" aria-label="Mostrar senha">${I.olho}</button></span>
    ${E.erros.login ? `<span class="erro" role="alert">${esc(E.erros.login)}</span>` : ''}
  </div>
  <button type="submit" class="btn btn-primary w-100 btn-bloco">Entrar</button>
  <p class="login-ajuda"><button type="button" class="link" data-acao="esqueci-senha" aria-expanded="${v.esqueci ? 'true' : 'false'}">Esqueci minha senha</button>
    ${v.esqueci ? '<span class="login-dica">Procure o administrador: ele gera uma senha temporária.</span>' : ''}
    <br><button type="button" class="link" data-acao="pedir-acesso">Cadastrar novo usuário</button></p>
</form>`;
  }
  // pedido de acesso: fica pendente até o administrador aprovar em Equipe
  function modalPedido(v) {
    const er = E.erros.pedido;
    if (v.enviado) {
      return `
<div class="modal-content modal-p login" role="dialog" aria-modal="true" aria-labelledby="pa-tit">
  <div class="login-cab">
    <span class="cadeado">${I.check}</span>
    <h2 id="pa-tit">Pedido Enviado</h2>
    <p>O administrador vai aprovar o acesso em Equipe e entregar a senha temporária. No primeiro acesso, você cria a sua senha.</p>
  </div>
  <button type="button" class="btn btn-primary w-100 btn-bloco" data-acao="pedir-voltar">Voltar para entrar</button>
</div>`;
    }
    return `
<form class="modal-content modal-p login" role="dialog" aria-modal="true" aria-labelledby="pa-tit" data-form="pedido" novalidate>
  <div class="login-cab">
    <span class="cadeado">${I.usuario}</span>
    <h2 id="pa-tit">Solicitar Acesso</h2>
    <p>Informe o nome e o usuário da rede. O pedido vai para o administrador.</p>
  </div>
  <div class="campo">
    <label class="form-label" for="pa-nome">Nome</label>
    <input id="pa-nome" data-rascunho class="form-control" maxlength="30" autocomplete="name" ${er ? 'aria-invalid="true"' : ''}>
  </div>
  <div class="campo">
    <label class="form-label" for="pa-usr">Usuário da rede</label>
    <input id="pa-usr" data-rascunho class="form-control" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" ${er ? 'aria-invalid="true"' : ''}>
    ${er ? `<span class="erro" role="alert">${esc(er)}</span>` : ''}
  </div>
  <button type="submit" class="btn btn-primary w-100 btn-bloco">Enviar pedido</button>
  <p class="login-ajuda"><button type="button" class="link" data-acao="pedir-voltar">Voltar para entrar</button></p>
</form>`;
  }

  // primeiro acesso ou senha temporária: a entrada só termina depois de criar a senha pessoal. O X desiste de entrar.
  function modalSenha() {
    const er = E.erros.senha; const m = E.modalDados || {};
    return `
<form class="modal-content modal-p login" role="dialog" aria-modal="true" aria-labelledby="sn-tit" data-form="senha" novalidate>
  <button type="button" class="btn btn-icone fechar-canto" data-acao="sair" aria-label="Desistir de entrar">${I.fechar}</button>
  <div class="login-cab">
    <span class="cadeado">${I.cadeado}</span>
    <h2 id="sn-tit">Crie uma Nova Senha</h2>
    <p>Primeiro acesso ou senha temporária. Para continuar, defina uma senha pessoal com pelo menos 8 caracteres.</p>
  </div>
  ${m.atual ? '' : `<div class="campo">
    <label class="form-label" for="s-atual">Senha atual (a temporária)</label>
    <span class="com-ico">${I.cadeadoP}<input id="s-atual" data-rascunho class="form-control" type="password" autocomplete="current-password" ${er ? 'aria-invalid="true"' : ''}></span>
  </div>`}
  <div class="campo">
    <label class="form-label" for="s-nova">Nova senha</label>
    <span class="com-ico">${I.cadeadoP}<input id="s-nova" data-rascunho class="form-control" type="password" autocomplete="new-password" ${er ? 'aria-invalid="true"' : ''}></span>
  </div>
  <div class="campo">
    <label class="form-label" for="s-conf">Confirmar a nova senha</label>
    <span class="com-ico">${I.cadeadoP}<input id="s-conf" data-rascunho class="form-control" type="password" autocomplete="new-password" ${er ? 'aria-invalid="true"' : ''}></span>
    ${er ? `<span class="erro" role="alert">${esc(er)}</span>` : ''}
  </div>
  <button type="submit" class="btn btn-primary w-100 btn-bloco">Salvar e entrar</button>
</form>`;
  }
  const focar = (id) => setTimeout(() => { const el = document.getElementById(id); if (el) el.focus(); }, 0);
  function abrirLogin(motivo) {
    E.modal = 'login'; E.modalDados = { motivo }; E.erros = {}; E.limparRascunho = true; E.aberta = null; E.menu = null;
    desenhar(); focar('l-usr');
  }
  // a sessão acabou (saiu, expirou, conta desativada ou senha redefinida): volta à consulta sem login
  async function sairDaSessao() {
    fecharJanela();
    Object.assign(E, { usuario: null, perfil: null, lixeira: [], solicitacoes: [], precos: null,
      aberta: null, subRasc: {}, subDesc: {}, sujo: false, cfg: null, modal: null, modalDados: null, menu: null, filtroResp: '' });
    try { await carregarTudo(); } catch (e) { E.carregado = false; }
  }
  function sessaoEncerrada(msg) { sairDaSessao().then(() => abrirLogin(msg)); }
  // com a sessão aberta: cria a senha pessoal, se for o caso, e carrega os dados do banco
  async function iniciarSessao(s, senhaDigitada) {
    E.usuario = s.id; E.perfil = s.perfil;
    if (s.deveTrocarSenha) {
      E.modal = 'senha'; E.modalDados = { atual: senhaDigitada || '' }; E.erros = {}; E.limparRascunho = true;
      desenhar(); focar(senhaDigitada ? 's-nova' : 's-atual'); return;
    }
    await carregarTudo();
    E.modal = null; E.modalDados = null; E.erros = {}; E.limparRascunho = true; E.menu = null;
    desenhar();
  }
  async function carregarTudo() {
    // os valores do custo só servem à Configuração e ao relatório, que exigem login
    const [cat, pessoas, demandas, precos] = await Promise.all([api('GET', 'catalogos'), api('GET', 'pessoas'), api('GET', 'mudancas'), E.usuario ? api('GET', 'precos') : null]);
    aplicarCatalogo(cat); aplicarPessoas(pessoas); E.demandas = demandas; E.precos = precos;
    if (ehGestor()) await carregarCoordenador();
    E.carregado = true;
  }
  async function carregarCoordenador() {
    const [lixeira, solicitacoes] = await Promise.all([api('GET', 'lixeira'), api('GET', 'acesso/solicitacoes')]);
    E.lixeira = lixeira; E.solicitacoes = solicitacoes;
  }
  // relê demandas e pessoas (mudanças de outras pessoas e status automáticos do servidor); o card aberto vem completo
  async function recarregar() {
    if (E.usuario) {
      try { await api('GET', 'sessao'); } catch (e) {
        if (e.status !== 401) throw e;
        await sairDaSessao(); aviso('A sessão expirou. Entre de novo para alterar.', true); return;
      }
    }
    const [pessoas, demandas] = await Promise.all([api('GET', 'pessoas'), api('GET', 'mudancas')]);
    aplicarPessoas(pessoas); E.demandas = demandas;
    if (ehGestor()) await carregarCoordenador();
    if (E.aberta && demanda(E.aberta)) trocarDemanda(await api('GET', 'mudancas/' + E.aberta));
    else E.aberta = null;
  }
  // abre o card na hora e completa com o histórico, que não vem na lista
  async function abrirCard(id) {
    E.detDesl = null; E.editTk = false; E.aberta = id; E.aba = 'dados'; E.erros = {}; E.sujo = false; E.subRasc = {}; E.subDesc = {}; E.incSub = null;
    desenhar();
    try { const d = trocarDemanda(await api('GET', 'mudancas/' + id)); if (E.aberta === d.id) desenhar(); } catch (e) { if (e.status !== 401) { aviso(e.message, true); desenhar(); } }
  }

  // Perfis: técnico e administrador entram com login. O técnico faz tudo nas demandas; o administrador também cancela,
  // exclui, restaura da lixeira, aprova os acessos e mantém Equipe e Configuração. O servidor confere cada permissão.
  const ehGestor = () => E.perfil === 'COORDENADOR';
  // Concluída e Cancelada ficam só para consulta (no histórico ainda se registra andamento)
  const podeEditar = (d) => !!d && !!E.usuario && !FINAIS.includes(d.situacao);
  function precisaGestor() {
    if (ehGestor()) return false;
    if (!E.usuario) { abrirLogin('Esta ação é do administrador. Entre com o seu usuário.'); return true; }
    aviso('Somente o administrador pode fazer isso.', true); desenhar(); return true;
  }
  function precisaEditar(d) {
    if (podeEditar(d)) return false;
    if (!E.usuario) { abrirLogin('Entre com o seu usuário para alterar a demanda.'); return true; }
    if (d) { aviso('Demanda encerrada: somente consulta.', true); desenhar(); }
    return true;
  }
  // executa uma chamada ao servidor; o erro vira aviso na tela (sem sessão, o modal de entrada já abriu)
  async function acao(fn) {
    if (E.ocupado) return;
    E.ocupado = true; document.body.classList.add('ocupado');
    try { await fn(); } catch (e) {
      if (!(e instanceof ErroApi)) { console.error(e); aviso('Erro inesperado na tela. Recarregue a página.', true); desenhar(); }
      else if (e.status !== 401) {
        if (e.status === 404 || e.status === 409) { try { await recarregar(); } catch (x) { /* a mensagem abaixo já orienta */ } }
        aviso(e.message, true); desenhar();
      }
    } finally { E.ocupado = false; document.body.classList.remove('ocupado'); }
  }

  // ------------------------------------------------------------------ equipe
  const cores = (nome, sel) => `<span class="cores" role="radiogroup" aria-label="Cor">${CORES_EQUIPE.map((c) => `<label class="cor-op" style="--c:${corOk(c)}" title="${c}"><input type="radio" name="${nome}" value="${c}" ${sel && corOk(sel) === c ? 'checked' : ''}><span></span></label>`).join('')}</span>`;
  function proximaCor() { const usadas = E.pessoas.filter((u) => u.ativo).map((u) => corOk(u.cor)); return CORES_EQUIPE.find((c) => !usadas.includes(c)) || CORES_EQUIPE[E.pessoas.length % CORES_EQUIPE.length]; }
  const textoAcesso = (u) => (u.acesso === 'aguardando' ? 'aguardando o primeiro acesso' : u.acesso === 'desativado' ? 'excluído (o nome fica no histórico)' : 'último acesso em ' + brHora(u.ultimoAcesso));

  function modalEquipe() {
    const v = E.modalDados || {};
    if (v.transf) return modalTransferir(v.transf);
    const lista = E.pessoas.slice().sort((a, b) => (b.ativo - a.ativo) || porNome(a, b));
    const linha = (u) => {
      const tec = u.perfil === 'TECNICO'; const eu = u.id === E.usuario;
      const ab = tec ? abertasDe(u.id).length : 0; const tot = E.demandas.filter((d) => d.responsavel === u.id).length;
      if (v.editar === u.id) {
        return `<li class="list-group-item eq-linha editando"><form class="eq-edit" data-form="equipe-edit" data-id="${esc(u.id)}" novalidate>
          ${avatar(u.id)}
          <span class="campo"><label class="visually-hidden" for="ed-nome">Nome</label><input id="ed-nome" data-rascunho class="form-control" value="${esc(u.nome)}" maxlength="${Math.max(30, (u.nome || '').length)}" ${E.erros.eqEdit ? 'aria-invalid="true"' : ''}></span>
          ${cores('ed-cor', u.cor)}
          <span class="eq-acoes"><button type="button" class="btn btn-link" data-acao="eq-cancelar">Cancelar</button><button type="submit" class="btn btn-primary">Salvar</button></span>
        </form>${E.erros.eqEdit ? `<span class="erro eq-erro">${esc(E.erros.eqEdit)}</span>` : ''}</li>`;
      }
      return `<li class="list-group-item eq-linha ${u.ativo ? '' : 'inativa'}">
        ${avatar(u.id)}
        <span class="eq-nome"><span class="eq-id"><b>${esc(u.nome)}</b><small class="eq-usr"><span class="mono" title="Usuário para entrar">${esc(u.login)}</span> · ${tec ? 'Técnico' : 'Administrador'} · ${esc(textoAcesso(u))}</small></span>${u.ativo ? '' : '<span class="badge tag-inativo">Excluído</span>'}</span>
        <span class="eq-carga">${tec ? `<b>${ab}</b> em aberto<span class="eq-tot">· ${tot} no total</span>` : 'Carga compartilhada'}</span>
        <span class="eq-acoes">
          ${u.ativo ? `<button type="button" class="btn btn-icone" data-acao="eq-editar" data-v="${esc(u.id)}" aria-label="Editar ${esc(u.nome)}" title="Editar">${svg(15, '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>', 1.9)}</button>` : '<span></span>'}
          ${ab ? `<button type="button" class="btn btn-outline-secondary btn-sm" data-acao="eq-transferir" data-v="${esc(u.id)}">${svg(14, '<path d="M4 8h13l-3-3M20 16H7l3 3"/>', 2)}Transferir</button>` : '<span></span>'}
          ${u.ativo && !eu ? `<button type="button" class="btn btn-sm btn-link eq-desat" data-acao="eq-senha" data-v="${esc(u.id)}" title="Gerar senha temporária">Redefinir senha</button>` : '<span></span>'}
          ${eu || !tec ? '<span></span>' : u.ativo ? `<button type="button" class="btn btn-sm btn-link eq-desat" data-acao="eq-excluir" data-v="${esc(u.id)}">Excluir</button>` : `<button type="button" class="btn btn-sm btn-outline-secondary" data-acao="eq-reativar" data-v="${esc(u.id)}">Reativar</button>`}
        </span>
      </li>`;
    };
    const pedido = (s) => `<li class="list-group-item eq-linha">
        <span class="avatar vazio">?</span>
        <span class="eq-nome"><span class="eq-id"><b>${esc(s.nome)}</b><small class="eq-usr"><span class="mono">${esc(s.login)}</span> · pedido em ${esc(brHora(s.pedidaEm))}</small></span></span>
        <span class="sol-acoes">
          <button type="button" class="btn btn-sm btn-link eq-desat" data-acao="sol-recusar" data-id="${s.id}">Recusar</button>
          <button type="button" class="btn btn-sm btn-primary" data-acao="sol-aprovar" data-id="${s.id}">Aprovar</button>
        </span>
      </li>`;
    const ativas = E.pessoas.filter((u) => u.ativo).length; const inativas = E.pessoas.length - ativas;
    return `
<div class="modal-content modal-m equipe" role="dialog" aria-modal="true" aria-labelledby="eq-tit">
  <header class="modal-header"><div><h2 class="modal-title" id="eq-tit">Equipe</h2><p>Contas do administrador e dos técnicos.</p></div>
    <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body corpo-blocos">
    ${E.solicitacoes.length ? bloco('Pedidos de Acesso', E.solicitacoes.length + (E.solicitacoes.length === 1 ? ' pendente' : ' pendentes'), `<ul class="list-group list-group-flush eq-lista">${E.solicitacoes.map(pedido).join('')}</ul>`, '', 'sol-bloco') : ''}
    ${bloco('Incluir Pessoa', '', `
      <form class="eq-add" data-form="equipe-add" novalidate>
        <span class="campo"><label class="form-label" for="eq-nome">Nome</label><input id="eq-nome" data-rascunho class="form-control" maxlength="30" ${E.erros.eqAdd ? 'aria-invalid="true"' : ''}></span>
        <span class="campo"><label class="form-label" for="eq-login">Usuário da rede</label><input id="eq-login" data-rascunho class="form-control" maxlength="20" autocapitalize="none" spellcheck="false" ${E.erros.eqAdd ? 'aria-invalid="true"' : ''}></span>
        <span class="campo"><span class="rotulo">Cor</span>${cores('eq-cor', proximaCor())}</span>
        <button type="submit" class="btn btn-primary btn-lg">${I.mais}Incluir</button>
      </form>
      ${E.erros.eqAdd ? `<span class="erro">${esc(E.erros.eqAdd)}</span>` : ''}`)}
    ${bloco('Pessoas', `${ativas} ${ativas === 1 ? 'ativa' : 'ativas'}${inativas ? ' · ' + inativas + (inativas === 1 ? ' excluída' : ' excluídas') : ''}`, lista.length ? `<ul class="list-group list-group-flush eq-lista">${lista.map(linha).join('')}</ul>` : '<p class="vazio-bloco">Nenhuma pessoa cadastrada.</p>', '', 'tabela-bloco')}
  </div>
  <footer class="modal-footer">${flash('equipe')}<span class="esp"></span><button type="button" class="btn btn-primary btn-lg" data-acao="fechar-modal">Fechar</button></footer>
</div>`;
  }
  // a senha temporária aparece uma única vez, para o administrador entregar à pessoa; Fechar volta à Equipe
  function mostrarSenha(titulo, r) {
    E.modal = 'confirmar';
    E.modalDados = { titulo, texto: 'Senha temporária de ' + r.pessoa.nome + ' (usuário ' + r.pessoa.login + '), válida até ' + brHora(r.expiraEm) + '. Anote e entregue à pessoa: ela não será mostrada de novo. No primeiro acesso, a pessoa cria a senha pessoal.', senha: r.senha, ok: true, soFechar: true, voltarPara: 'equipe' };
    desenhar();
  }

  function modalTransferir(t) {
    const de = usr(t.de); const ls = abertasDe(t.de).sort((a, b) => (a.inicio || '9').localeCompare(b.inicio || '9'));
    const marcadas = t.marcadas || ls.map((d) => d.id);
    const destinos = ativos().filter((u) => u.id !== t.de);
    return `
<form class="modal-content modal-m equipe" role="dialog" aria-modal="true" aria-labelledby="tr-tit" data-form="equipe-transf" novalidate>
  <header class="modal-header"><div><h2 class="modal-title" id="tr-tit">${t.desativar ? 'Excluir ' + esc(de.curto) : 'Transferir Demandas'}</h2><p>${t.desativar
    ? esc(de.nome) + ' tem ' + ls.length + (ls.length === 1 ? ' demanda' : ' demandas') + ' em aberto. Escolha quem assume antes de excluir.'
    : 'Passe as demandas em aberto de ' + esc(de.nome) + ' para outra pessoa da equipe.'}</p></div>
    <button type="button" class="btn btn-icone" data-acao="eq-voltar" aria-label="Voltar">${I.fechar}</button></header>
  <div class="modal-body corpo-blocos">
    <div class="tr-de-para">
      <span class="campo tr-de"><span class="form-label">De</span><span class="tr-pessoa">${avatar(de.id, 'sm')}<b>${esc(de.nome)}</b></span></span>
      <span class="tr-seta" aria-hidden="true">${svg(18, '<path d="M5 12h14M13 6l6 6-6 6"/>', 2)}</span>
      <span class="campo tr-para"><label class="form-label" for="tr-dest">Para</label>
        <select id="tr-dest" data-rascunho class="form-select sel-g" ${E.erros.transf ? 'aria-invalid="true"' : ''}><option value="">Escolher pessoa…</option>${destinos.map((u) => `<option value="${esc(u.id)}" ${t.para === u.id ? 'selected' : ''}>${esc(u.nome)} · ${abertasDe(u.id).length} em aberto</option>`).join('')}<option value="${COORD}" ${t.para === COORD ? 'selected' : ''}>Administrador · ${abertasDe(COORD).length} em aberto</option></select>
      </span>
    </div>
    ${E.erros.transf ? `<span class="erro">${esc(E.erros.transf)}</span>` : ''}
    ${bloco('Demandas em aberto', `<button type="button" class="link" data-acao="tr-todas">${marcadas.length === ls.length ? 'Desmarcar todas' : 'Marcar todas'}</button>`, `<ul class="tr-lista">${ls.map((d) => `<li><label class="tr-item">
        <input type="checkbox" name="tr-d" value="${d.id}" ${marcadas.includes(d.id) ? 'checked' : ''}>
        <span class="tr-sei mono">${esc(d.sei || 'Fora do SEI')}</span>
        <span class="tr-local">${esc(d.comarca)}</span>
        <span class="tr-data">${d.inicio ? esc(agendaTexto(d)) : 'Sem data'}</span>
        <span class="badge tr-sit" data-sit="${esc(d.situacao)}">${esc(sit(d.situacao).um)}</span>
      </label></li>`).join('')}</ul>`, '', 'tabela-bloco')}
    ${t.desativar ? '<p class="tr-nota">As demandas desmarcadas vão para o Administrador: ninguém excluído fica com demanda em aberto.</p>' : ''}
  </div>
  <footer class="modal-footer">
    <button type="button" class="btn btn-link btn-lg" data-acao="eq-voltar">Voltar</button><span class="esp"></span>
    <button type="submit" class="btn btn-primary btn-lg" id="tr-ok">${t.desativar ? 'Transferir e excluir' : 'Transferir'}</button>
  </footer>
</form>`;
  }

  // texto padrão para o SEI: agendamento + subtickets por empresa
  // 13:00 → 13hs; 13:30 → 13h30
  function horaSEI(h) { if (!h) return 'a definir'; const [hh, mm] = h.split(':'); return Number(hh) + (mm === '00' ? 'hs' : 'h' + mm); }
  function textoAcionamento(d) {
    const emp = nomesEmpresas().map((e) => [e, d.subtickets.filter((x) => x.empresa === e).map((x) => x.numero)]).filter(([, ls]) => ls.length);
    const varias = emp.length !== 1;
    const ag = !d.inicio ? 'Agendamento: a definir.'
      : 'Agendamento:\nData de Início: ' + br(d.inicio) + (variosDias(d) ? '\nData para Conclusão: ' + br(d.fim) : '') + '\nHorário: ' + horaSEI(d.hora);
    return 'Ao Serviço de Gestão de Mudanças,\n\n'
      + 'Em atenção ao Agendamento (), informo que ' + (varias ? 'as empresas contratadas da DITIC já foram acionadas' : 'a empresa contratada da DITIC já foi acionada') + ' para o atendimento da demanda:\n\n'
      + ag + '\n\n'
      + (emp.length ? 'Tickets:\n\n' + emp.map(([e, ls]) => e + ': ' + ls.join(' / ')).join('\n') + '\n\n' : '')
      + 'Era o que cumpria informar.';
  }
  function modalAcionamento() {
    const d = demanda(E.modalDados && E.modalDados.id); if (!d) return '';
    const semSub = !d.subtickets.length;
    return `
<div class="modal-content modal-m acion" role="dialog" aria-modal="true" aria-labelledby="ac-tit">
  <header class="modal-header"><div><h2 class="modal-title" id="ac-tit">Informação de Acionamento</h2><p>Texto gerado automaticamente, cabe revisão.</p></div>
    <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body corpo-blocos">
    ${semSub ? `<p class="alert alert-warning ac-aviso">${I.alerta}<span>Esta demanda ainda não possui subtickets cadastrados.</span></p>` : ''}
    ${!d.inicio ? `<p class="alert alert-warning ac-aviso">${I.alerta}<span>A demanda está sem data de agendamento.</span></p>` : ''}
    <label class="visually-hidden" for="ac-texto">Texto da informação</label>
    <textarea id="ac-texto" data-rascunho class="form-control txt ac-texto" rows="12" spellcheck="false">${esc(textoAcionamento(d))}</textarea>
  </div>
  <footer class="modal-footer">${flash('acionamento')}<span class="esp"></span>
    <button type="button" class="btn btn-link btn-lg" data-acao="fechar-modal">Fechar</button>
    <button type="button" class="btn btn-primary btn-lg" data-acao="copiar-acionamento">${I.copiar}Copiar texto</button>
  </footer>
</div>`;
  }

  // ------------------------------------------------------------------ relatório de execução de mudança (PDF, modelo-mestre)
  // data do acionamento: gravada quando a demanda vira Acionada (ou Em atendimento pela automação)
  const dataAcionamento = (d) => (d.acionadaEm ? br(d.acionadaEm) : '');
  // Infraestrutura (WECOM) sem metro linear: a verba estimada é explicada antes de "Era o que cabia informar."
  const notaVerba = (v, c) => 'A demanda referente a Instalação de Infraestrutura (WECOM), ticket ' + v.numero + ', utiliza o valor de verba de ' + reais(v.valor) + ' somado ao valor total do relatório. Valor estimado com base em uma média de ' + c.metrosEstimados + ' metros lineares de instalação. O valor por metro linear consiste em ' + reais(c.valorMetro) + '.';
  // c = custo calculado pelo servidor (GET /api/mudancas/{id}/custo), em centavos
  function montarRelatorio(d, c) {
    const tem = (serv) => d.subtickets.some((x) => x.finalidade === serv);
    // a Realocação da WECOM aparece no quadro do relatório como Mudança de Local
    const sv = { predio: tem('Mudança de Prédio'), desinst: tem('Desinstalação'), local: tem('Mudança de Local') || tem('Realocação'), inst: tem('Instalação') };
    const lugar = predio(d.comarca) || d.comarca || '';
    const origem = []; const destino = [];
    // a Desinstalação da Selbetti (multifuncional) não vai para lugar nenhum: não conta para origem e destino
    const desinstLocal = d.subtickets.some((x) => x.finalidade === 'Desinstalação' && x.empresa !== 'Selbetti');
    // o local da demanda vem primeiro nas duas colunas; o DMP (de onde vem ou para onde vai o equipamento) depois
    if (sv.local || sv.predio || desinstLocal) origem.push(lugar);
    if (sv.inst) origem.push('DMP');
    if (sv.local || sv.predio || sv.inst || !desinstLocal) destino.push(lugar);
    if (desinstLocal) destino.push('DMP – Carga CDS');
    // serviços de rede não são "de equipamentos de informática" no texto do relatório
    const SO_REDE = ['Infraestrutura', 'Habilitação de Pontos de Rede'];
    const frase = (serv) => (serv || 'Atendimento').replace(/ de (Local|Prédio|Pontos de Rede)$/, (m) => m.toLowerCase()) + (SO_REDE.includes(serv) ? '' : ' de equipamentos de informática');
    // descrição própria por empresa e serviço; o que não está aqui usa a frase padrão acima
    // WECOM: contrato das Salas de Audiência Digital. Selbetti: só multifuncionais (impressoras).
    // CADI: os pontos de rede habilitados são para as multifuncionais da Selbetti.
    const FRASE_EMPRESA = {
      WECOM: {
        'Instalação': 'Instalação de novos equipamentos de informática',
        'Infraestrutura': 'Instalação de Infraestrutura (redes lógicas, elétricas, canaletas e suportes para TV)',
        'Realocação': 'Realocação de equipamentos de informática'
      },
      Selbetti: {
        'Instalação': 'Instalação de nova multifuncional Selbetti',
        'Desinstalação': 'Desinstalação de multifuncional Selbetti',
        'Mudança de Local': 'Mudança de local de multifuncional Selbetti',
        'Mudança de Prédio': 'Mudança de prédio de multifuncional Selbetti'
      },
      CADI: { 'Habilitação de Pontos de Rede': 'Habilitação de pontos de rede para multifuncionais Selbetti' }
    };
    // um item por subticket, na ordem das empresas; o local fica só no texto de abertura do relatório
    const itens = [];
    nomesEmpresas().forEach((e) => d.subtickets.filter((x) => x.empresa === e).forEach((x) => {
      const q = x.quantidade; const wecom = e === 'WECOM';
      itens.push(((FRASE_EMPRESA[e] || {})[x.finalidade] || frase(x.finalidade)) + (q ? ', em total de ' + String(q).padStart(2, '0') + (q === 1 ? ' serviço' : ' serviços') : '') + (wecom ? ', se tratando de contrato referente às Salas de Audiência Digital' : '') + '. A atividade foi executada pela contratada ' + e + ' através do ticket ' + x.numero + '.');
    }));
    // empresas pagas por serviço (CDS e WECOM): há valor a pagar e não entra a frase do valor global do contrato
    const pago = d.subtickets.some((x) => pagaPorServico(x.empresa));
    const notas = c.verbas.map((v) => notaVerba(v, c));
    return { lugar, acionamento: dataAcionamento(d), execucao: d.inicio ? agendaTexto(d) : '', servicos: sv, origem: [...new Set(origem)], destino: [...new Set(destino)], custo: !pago ? '-' : (c.total ? moeda(c.total) : ''), total: c.total, wecom: c.wecom || 0, infra: c.infra, itens, global: !pago, notas, notasSemInfra: c.infra ? [OBS_SEM_INFRA] : [], semPreco: c.semPreco };
  }
  // Relatório: janela solta (sem esmaecer o fundo), arrastável pelo cabeçalho. Fica fora do #app, então o card de baixo
  // continua em uso e o redesenho da tela não apaga o que foi editado no relatório
  const janelaEl = document.createElement('div'); janelaEl.id = 'janela-relat'; document.body.appendChild(janelaEl);
  function abrirJanela(id, custo) {
    E.janela = { id, custo }; janelaEl.innerHTML = modalRelatorio();
    const j = janelaEl.querySelector('.janela'); if (!j) { fecharJanela(); return; }
    ajustaTextos();
    const p = E.janelaPos || { x: (window.innerWidth - j.offsetWidth) / 2, y: (window.innerHeight - j.offsetHeight) / 2 };
    posicionarJanela(j, p.x, p.y);
  }
  function fecharJanela() { E.janela = null; janelaEl.innerHTML = ''; }
  // mantém pelo menos o cabeçalho dentro da tela
  function posicionarJanela(j, x, y) {
    const mx = Math.max(0, window.innerWidth - j.offsetWidth); const my = Math.max(0, window.innerHeight - 64);
    x = Math.min(Math.max(0, x), mx); y = Math.min(Math.max(0, y), my);
    j.style.left = Math.round(x) + 'px'; j.style.top = Math.round(y) + 'px'; E.janelaPos = { x, y };
  }
  let ARRASTO = null;
  janelaEl.addEventListener('pointerdown', (ev) => {
    const cab = ev.target.closest('.janela .modal-header'); if (!cab || ev.target.closest('button, a, input, textarea, select') || ev.button !== 0) return;
    const j = cab.closest('.janela'); const r = j.getBoundingClientRect();
    ARRASTO = { j, dx: ev.clientX - r.left, dy: ev.clientY - r.top }; cab.setPointerCapture(ev.pointerId); j.classList.add('arrastando'); ev.preventDefault();
  });
  janelaEl.addEventListener('pointermove', (ev) => { if (ARRASTO) posicionarJanela(ARRASTO.j, ev.clientX - ARRASTO.dx, ev.clientY - ARRASTO.dy); });
  const soltar = () => { if (ARRASTO) { ARRASTO.j.classList.remove('arrastando'); ARRASTO = null; } };
  janelaEl.addEventListener('pointerup', soltar); janelaEl.addEventListener('pointercancel', soltar);
  window.addEventListener('resize', () => { const j = janelaEl.querySelector('.janela'); if (j && E.janelaPos) posicionarJanela(j, E.janelaPos.x, E.janelaPos.y); });

  function modalRelatorio() {
    const m = E.janela || {}; const d = demanda(m.id); if (!d || !m.custo) return '';
    const r = montarRelatorio(d, m.custo); const sv = r.servicos;
    const ck = (id, rot, on, cls = '') => `<label class="check rl-ck ${cls}"><input type="checkbox" id="${id}" data-rascunho ${on ? 'checked' : ''}><span>${rot}</span></label>`;
    return `
<div class="modal-content modal-m relat janela" role="dialog" aria-modal="false" aria-labelledby="rl-tit">
  <header class="modal-header" title="Arraste para mover a janela"><div><h2 class="modal-title" id="rl-tit">Relatório de Execução de Mudança</h2><p>Preenchido automaticamente com os dados da demanda, conferir os dados antes de gerar o relatório.</p></div>
    <button type="button" class="btn btn-icone" data-acao="fechar-janela" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body corpo-blocos">
    ${d.subtickets.length ? '' : `<p class="alert alert-warning ac-aviso">${I.alerta}<span>Esta demanda não tem subtickets. Marque os serviços, preencha os itens e confira a frase de custo antes de baixar.</span></p>`}
    ${r.semPreco.length ? `<p class="alert alert-warning ac-aviso">${I.alerta}<span>Sem valor na soma: ${r.semPreco.length > 1 ? 'tickets' : 'ticket'} ${esc(r.semPreco.join(', '))}. Confira a região do local e o serviço, e ajuste o custo antes de baixar.</span></p>` : ''}
    ${bloco('Datas e serviços', '', `
      <div class="row duplo">
        <div class="col-md-6 campo"><label class="form-label" for="rl-acion">Data do acionamento</label><input id="rl-acion" data-rascunho class="form-control" value="${esc(r.acionamento)}" placeholder="dd/mm/aaaa"></div>
        <div class="col-md-6 campo"><label class="form-label" for="rl-exec">Data da execução</label><input id="rl-exec" data-rascunho class="form-control" value="${esc(r.execucao)}" placeholder="dd/mm/aaaa"></div>
      </div>
      <div class="campo"><span class="rotulo">Serviços realizados</span><div class="rl-servs">${ck('rl-predio', 'Mudança de Prédio', sv.predio)}${ck('rl-desinst', 'Desinstalação', sv.desinst)}${ck('rl-local', 'Mudança de Local', sv.local)}${ck('rl-inst', 'Instalação', sv.inst)}</div></div>`)}
    ${bloco('Locais e custo', '', `
      <div class="row duplo">
        <div class="col-md-6 campo"><label class="form-label" for="rl-origem">Local de origem <em>(um por linha)</em></label><textarea id="rl-origem" data-rascunho class="form-control txt" rows="3">${esc(r.origem.join('\n'))}</textarea></div>
        <div class="col-md-6 campo"><label class="form-label" for="rl-destino">Local de destino <em>(um por linha)</em></label><textarea id="rl-destino" data-rascunho class="form-control txt" rows="3">${esc(r.destino.join('\n'))}</textarea></div>
      </div>
      <div class="campo rl-custo"><label class="form-label" for="rl-custo">Custo (aproximado)</label><input id="rl-custo" data-rascunho class="form-control" value="${esc(r.custo)}" placeholder="R$ 0,00"></div>
      ${r.wecom || r.infra ? `<div class="rl-somas">${r.wecom ? ck('rl-wecom', 'Somar custos referente aos serviços da Wecom no Relatório', true) : ''}${r.infra ? ck('rl-infra', 'Somar a Infraestrutura (WECOM) no custo', true, r.wecom ? 'rl-dep' : '') : ''}</div>` : ''}`)}
    ${bloco('Descrição', r.itens.length + (r.itens.length === 1 ? ' item' : ' itens'), `
      <div class="campo"><label for="rl-itens" class="visually-hidden">Descrição</label><textarea id="rl-itens" data-rascunho class="form-control txt" rows="8">${esc(r.itens.concat(r.notas).join('\n\n'))}</textarea></div>`)}
  </div>
  <footer class="modal-footer"><span class="esp"></span>
    <button type="button" class="btn btn-link btn-lg" data-acao="fechar-janela">Fechar</button>
    <button type="button" class="btn btn-primary btn-lg" data-acao="baixar-relatorio">${I.baixar}Baixar PDF</button>
  </footer>
</div>`;
  }
  // Configuração de valores: edita em rascunho (E.cfg.v) e só salva depois do Sim
  // CDS: E.precos.cds = [{ servico, valores: [um por região, na ordem de E.precos.regioes] }]
  // WECOM: metro é o valor do metro linear da Infraestrutura, mas o campo leva só o nome do serviço
  const WECOM_CAMPOS = [['realocacao', 'Realocação'], ['instalacao', 'Instalação'], ['metro', 'Infraestrutura']];
  function cfgCampos() {
    const p = E.precos; const ls = [];
    p.cds.forEach((sv, si) => p.regioes.forEach((r, ri) => ls.push({ id: 'pc-' + si + '-' + ri, atual: sv.valores[ri] })));
    WECOM_CAMPOS.forEach(([k]) => ls.push({ id: 'pw-' + k, atual: p.wecom[k] }));
    return ls;
  }
  function cfgRascunho() { const v = {}; cfgCampos().forEach((c) => { v[c.id] = valorCampo(c.atual); }); return v; }
  function cfgEstado() {
    const campos = cfgCampos().map((c) => { const novo = lerValor(E.cfg.v[c.id]); return Object.assign(c, { invalido: novo === null, mudou: novo !== null && centavos(novo) !== centavos(c.atual) }); });
    return { campos, mudancas: campos.filter((c) => c.mudou), invalidos: campos.filter((c) => c.invalido) };
  }
  function modalConfig() {
    const c = E.cfg; const p = E.precos;
    const celula = (sv, si, ri) => `<td><input id="pc-${si}-${ri}" data-cfg="1" class="form-control inp-valor" inputmode="decimal" autocomplete="off" aria-label="${esc(sv.servico)}, ${esc(p.regioes[ri])}" value="${esc(c.v['pc-' + si + '-' + ri])}"></td>`;
    const wecom = ([k, rot]) => `<div class="col-md-4 campo"><label class="form-label" for="pw-${k}">${esc(rot)}</label><input id="pw-${k}" data-cfg="1" class="form-control" inputmode="decimal" autocomplete="off" value="${esc(c.v['pw-' + k])}"></div>`;
    return `
<form class="modal-content modal-m config" role="dialog" aria-modal="true" aria-labelledby="cf-tit" data-form="config" novalidate>
  <header class="modal-header"><div><h2 class="modal-title" id="cf-tit">Configuração de Valores</h2><p>Valores usados no custo do relatório.</p></div>
    <button type="button" class="btn btn-icone" data-acao="cfg-fechar" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body corpo-blocos">
    ${bloco('CDS', 'Por região e serviço', `<table class="table tabela cfg-tab">
      <thead><tr><th>Região</th>${p.cds.map((sv) => `<th>${esc(sv.servico)}</th>`).join('')}</tr></thead>
      <tbody>${p.regioes.map((r, ri) => `<tr><td>${esc(r)}</td>${p.cds.map((sv, si) => celula(sv, si, ri)).join('')}</tr>`).join('')}</tbody>
    </table>`, '', 'tabela-bloco')}
    ${bloco('WECOM', '', `<div class="row duplo">${WECOM_CAMPOS.map(wecom).join('')}</div>`)}
  </div>
  <footer class="modal-footer"><span id="cfg-erro" class="erro" role="alert"></span><span class="esp"></span>
    <button type="button" class="btn btn-link btn-lg" data-acao="cfg-fechar">Fechar</button>
    <button type="submit" id="cfg-salvar" class="btn btn-primary btn-lg">Salvar Alterações</button>
  </footer>
</form>`;
  }
  // atualiza a tela enquanto a pessoa digita, sem redesenhar (o foco e o cursor ficam onde estão)
  function atualizaConfig() {
    if (!E.cfg) return;
    const st = cfgEstado(); const erro = (c) => c.invalido && (E.cfg.tentou || E.cfg.tocados[c.id]);
    st.campos.forEach((c) => { const el = document.getElementById(c.id); if (!el) return; if (erro(c)) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); });
    const msg = document.getElementById('cfg-erro'); if (msg) msg.textContent = st.campos.some(erro) ? 'Confira os valores destacados. Use o formato 125,00.' : '';
    const bt = document.getElementById('cfg-salvar'); if (bt) bt.disabled = !st.mudancas.length && !st.invalidos.length;
  }
  function cfgFechar() { E.cfg = null; E.modal = null; E.modalDados = null; E.erros = {}; desenhar(); }
  function cfgPedirSalvar() {
    const st = cfgEstado();
    if (st.invalidos.length) { E.cfg.tentou = true; atualizaConfig(); const el = document.getElementById(st.invalidos[0].id); if (el) el.focus(); return; }
    const n = st.mudancas.length; if (!n) return;
    E.modal = 'confirmar';
    E.modalDados = { titulo: 'Salvar Alterações?', texto: (n === 1 ? '1 valor será alterado' : n + ' valores serão alterados') + ' nos relatórios gerados a partir de agora.', botao: 'Sim', voltar: 'Não', acao: () => acao(cfgSalvar) };
    desenhar();
  }
  async function cfgSalvar() {
    const v = E.cfg.v; const p = E.precos;
    const novos = {
      regioes: p.regioes,
      cds: p.cds.map((sv, si) => ({ servico: sv.servico, valores: p.regioes.map((r, ri) => lerValor(v['pc-' + si + '-' + ri])) })),
      wecom: Object.fromEntries(WECOM_CAMPOS.map(([k]) => [k, lerValor(v['pw-' + k])]))
    };
    const r = await api('PUT', 'precos', novos);
    E.precos = await api('GET', 'precos'); E.cfg = { v: cfgRascunho(), tocados: {} };
    // o resultado aparece na mesma janela da confirmação; Fechar volta à tela de valores
    const n = r.alterados;
    E.modal = 'confirmar'; E.modalDados = { titulo: 'Valores Atualizados', texto: n === 1 ? '1 valor foi atualizado.' : n + ' valores foram atualizados.', ok: true, soFechar: true };
    desenhar();
  }
  // baixa o arquivo pelo navegador
  function salvarArquivo(nome, bytes) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); const a = document.createElement('a');
    a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  // observações de custo da Infraestrutura (WECOM): entram no PDF sem número, antes de "Era o que cabia informar."
  const RE_OBS = /^(A demanda referente a Instalação de Infraestrutura|O valor d[ae] Instalação de Infraestrutura|Os valores referentes aos serviços realizados pela contratada WECOM)/;
  // Infraestrutura fora da soma: uma frase só, qualquer que seja o número de tickets
  const OBS_SEM_INFRA = 'O valor de Instalação de Infraestrutura (WECOM) referente ao Contrato de Salas de Audiências Digitais, não consta na soma do valor total de custo discriminado neste relatório.';
  // WECOM fora da soma: esta frase só (já cobre a Infraestrutura, que também é da WECOM)
  const OBS_SEM_WECOM = 'Os valores referentes aos serviços realizados pela contratada WECOM não estão incluídos no valor global deste relatório.';
  const paragrafos = (t) => String(t).split(/\n\s*\n/).map((x) => x.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  // os checks tiram (ou devolvem) da soma os serviços da WECOM ou só a Infraestrutura, e trocam a observação da
  // Infraestrutura na Descrição, sem perder o resto do que foi editado. Sem a WECOM, o check da Infraestrutura fica
  // esmaecido (e guarda a marcação para quando a WECOM voltar)
  function atualizaSomas() {
    const m = E.janela || {}; const d = demanda(m.id); if (!d || !m.custo) return;
    const r = montarRelatorio(d, m.custo);
    const cw = document.getElementById('rl-wecom'); const ci = document.getElementById('rl-infra');
    const comWecom = !cw || cw.checked;
    if (ci) { ci.disabled = !comWecom; ci.closest('.rl-ck').classList.toggle('esmaecido', !comWecom); }
    const somar = comWecom && (!ci || ci.checked);
    // sem nada na soma (ex.: só WECOM e o check desmarcado), o custo fica "-" em vez de R$ 0,00
    const resto = Math.round((r.total - (!comWecom ? r.wecom : somar ? 0 : r.infra)) * 100) / 100;
    const custo = document.getElementById('rl-custo'); if (custo) custo.value = resto > 0 ? moeda(resto) : '-';
    const desc = document.getElementById('rl-itens');
    if (desc) desc.value = paragrafos(desc.value).filter((x) => !RE_OBS.test(x)).concat(!comWecom ? [OBS_SEM_WECOM] : somar ? r.notas : r.notasSemInfra).join('\n\n');
  }
  async function baixarRelatorio() {
    const m = E.janela || {}; const d = demanda(m.id); if (!d || !m.custo) return;
    const ln = (id) => val(id).split('\n').map((x) => x.trim()).filter(Boolean);
    const chk = (id) => { const x = document.getElementById(id); return !!(x && x.checked); };
    const base = montarRelatorio(d, m.custo);
    const r = {
      acionamento: val('rl-acion'), execucao: val('rl-exec'),
      servicos: { predio: chk('rl-predio'), desinst: chk('rl-desinst'), local: chk('rl-local'), inst: chk('rl-inst') },
      origem: ln('rl-origem'), destino: ln('rl-destino'), custo: val('rl-custo'),
      // na Descrição, as observações de custo (sem número no PDF) vêm depois dos itens numerados
      itens: paragrafos(val('rl-itens')).filter((x) => !RE_OBS.test(x)),
      global: base.global, lugar: base.lugar, notas: paragrafos(val('rl-itens')).filter((x) => RE_OBS.test(x))
    };
    salvarArquivo('Relatório de execução - ' + (d.sei ? d.sei.replace(/\//g, '-') : 'demanda ' + num4(d.id)) + '.pdf', RelatorioPDF.gerar(r));
    // o PDF não é guardado: só o registro no histórico
    trocarDemanda((await api('POST', 'mudancas/' + d.id + '/documento', { tipo: 'relatorio' })).demanda);
    aviso('Relatório gerado.'); desenhar();
  }

  // lixeira: só o administrador
  function modalLixeira() {
    if (!ehGestor()) return '';
    const ls = E.lixeira.slice().sort((a, b) => String(b.excluidaEm).localeCompare(String(a.excluidaEm)));
    const linha = (x) => {
      const r = diasRestantes(x);
      return `<li class="list-group-item lx-item">
        <span class="mv-corpo">
          <span class="mv-dem excl"><span class="mv-sei mono">${esc(x.sei || 'Fora do SEI')}</span><span class="mv-local">${esc(x.comarca || '')}</span></span>
          <span class="mv-txt">Motivo: ${esc(x.motivoExclusao)}</span>
          <small class="lx-meta">Excluída em ${esc(brHora(x.excluidaEm))} · estava ${esc(sit(x.situacao).um.toLowerCase())} · ${r === 1 ? 'resta 1 dia' : 'restam ' + r + ' dias'}</small>
        </span>
        <button type="button" class="btn btn-outline-secondary btn-sm" data-acao="restaurar" data-id="${x.id}">Restaurar</button>
      </li>`;
    };
    return `
<div class="modal-content modal-m lixeira" role="dialog" aria-modal="true" aria-labelledby="lx-tit">
  <header class="modal-header"><div><h2 class="modal-title" id="lx-tit">Lixeira</h2><p>Demandas excluídas podem ser restauradas em até ${DIAS_LIXEIRA} dias.</p></div>
    <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body">
    ${ls.length ? `<ol class="list-group list-group-flush lx-lista">${ls.map(linha).join('')}</ol>` : '<p class="vazio-bloco">A lixeira está vazia.</p>'}
  </div>
  <footer class="modal-footer">${flash('lixeira')}<span class="esp"></span><button type="button" class="btn btn-primary btn-lg" data-acao="fechar-modal">Fechar</button></footer>
</div>`;
  }

  // ------------------------------------------------------------------ subticket achado pela pesquisa da lista
  // Com os 7 dígitos de um subticket na pesquisa (colar "1.831.574" também serve), o card da demanda dele vira
  // o card do subticket (um ticket cinza, no alto da lista); o clique abre as informações dele. Só subticket (o ticket principal já está na linha da
  // demanda); o número é único entre as demandas, e as da lixeira ficam de fora. Sem custo: serve também sem login.
  function subticketExato(busca) {
    const n = String(busca || '').trim().replace(/[.\s]/g, '');
    if (!/^\d{7}$/.test(n)) return null;
    for (const d of E.demandas) { const s = d.subtickets.find((x) => x.numero === n); if (s) return { d, s }; }
    return null;
  }
  const qtdSub = (s) => [s.quantidade ? 'Qtd. ' + s.quantidade : '', s.metro ? s.metro + ' m' : ''].filter(Boolean).join(' · ');
  function telaSubLinha({ d, s }) {
    const q = qtdSub(s);
    return `
<article class="tk-card tk-linha" data-acao="ver-sub" data-id="${d.id}" data-v="${esc(s.numero)}" tabindex="0" role="button" aria-label="Subticket ${esc(s.numero)}, ${esc(s.empresa)}: ver as informações"><div class="tk-forma">
  <span class="tk-l-id">${I.ticket}<small>Subticket</small><span class="pt-n">${esc(s.numero)}</span></span>
  <span class="tk-l-serv"><span class="badge pt-tipo">${esc(s.empresa)}</span><span class="tk-txt">${esc(s.finalidade || 'Serviço não informado')}${q ? ' · ' + esc(q) : ''}</span></span>
  <span class="tk-l-dem"><span class="tk-txt">da demanda ${esc(d.sei || 'fora do SEI')} · ${esc(d.comarca || 'Local não informado')}</span><span class="pt-sit" data-sit="${esc(d.situacao)}"><span class="badge selo">${esc(sit(d.situacao).um)}</span></span></span>
</div></article>`;
  }
  function telaSubPostit({ d, s }) {
    const q = qtdSub(s);
    return `
<article class="tk-card tk-postit" data-acao="ver-sub" data-id="${d.id}" data-v="${esc(s.numero)}" tabindex="0" role="button" aria-label="Subticket ${esc(s.numero)}, ${esc(s.empresa)}: ver as informações"><div class="tk-forma">
  <div class="tk-p-topo"><span class="tk-p-rot">${I.ticket}Subticket</span><span class="badge pt-tipo">${esc(s.empresa)}</span></div>
  <span class="tk-p-num">${esc(s.numero)}</span>
  <p class="tk-p-serv">${esc(s.finalidade || 'Serviço não informado')}${q ? `<small>${esc(q)}</small>` : ''}</p>
  <div class="tk-p-pe">
    <span class="tk-txt">${esc(d.sei || 'Fora do SEI')}</span>
    <div class="pi-linha"><span class="tk-txt">${esc(d.comarca || 'Local não informado')}</span><span class="pt-sit" data-sit="${esc(d.situacao)}"><span class="badge selo">${esc(sit(d.situacao).um)}</span></span></div>
  </div>
</div></article>`;
  }
  // quem está com a demanda, como no cabeçalho do card
  function respTexto(d) {
    const u = usr(d.responsavel);
    if (d.situacao === 'concluida' && !d.responsavel) return 'Setor' + (d.tecnico ? ' · atendida por ' + esc(nomeUsr(d.tecnico)) : '');
    if (!u) return 'Sem responsável';
    return esc(u.id === COORD ? 'Administrador' : u.nome) + (u.id === COORD && d.tecnico ? ' · técnico ' + esc(nomeUsr(d.tecnico)) : '');
  }
  function modalSubticket() {
    const d = demanda(E.modalDados && E.modalDados.id);
    const s = d && d.subtickets.find((x) => x.numero === E.modalDados.numero);
    if (!s) return '';
    const copia = (n, rot) => `<button type="button" class="mini-copia vis" data-acao="copiar" data-v="${esc(n)}" aria-label="Copiar o ${rot} ${esc(n)}" title="Copiar número">${I.copiar}</button>`;
    const campo = (rot, val, cls) => `<div class="pt-campo ${cls || ''}"><dt>${rot}</dt><dd>${val}</dd></div>`;
    const vazio = (t) => `<span class="pt-vazio">${t}</span>`;
    const tk = bloco('Subticket', `<span class="badge pt-tipo">${esc(s.empresa)}</span>`, `<dl class="pt-dl">
        ${campo('Número', `<span class="pt-n pt-grande">${esc(s.numero)}</span>${copia(s.numero, 'subticket')}`)}
        ${campo('Serviço', s.finalidade ? esc(s.finalidade) : vazio('Não informado'))}
        ${campo('Quantidade', s.quantidade ? esc(s.quantidade) : vazio('—'))}
        ${campo('Metro linear', s.metro ? esc(s.metro) + ' m' : vazio('—'))}
        ${campo('Ticket principal da demanda', d.ticketPrincipal ? `<span class="pt-n">${esc(d.ticketPrincipal)}</span>${copia(d.ticketPrincipal, 'ticket principal')}` : vazio('Sem ticket principal'), 'largo')}
        ${campo('Descrição', s.descricao ? `<span class="pt-desc">${esc(s.descricao)}</span>` : vazio('Sem descrição.'), 'largo')}
      </dl>`);
    const dem = `<div class="pt-sit" data-sit="${esc(d.situacao)}">${bloco('Demanda', `<span class="pt-cab-dem">${barrasCx(d, true)}${seloStatus(d)}</span>`, `<dl class="pt-dl">
        ${campo('Local', esc(predio(d.comarca) || 'Local não informado'), 'duplo')}
        ${campo('Expediente SEI', d.sei ? `<span class="pt-n pt-sei">${esc(d.sei)}</span>${copia(d.sei, 'expediente')}` : 'Fora do SEI', 'duplo')}
        ${campo('Agendamento', d.inicio ? esc(agendaComHora(d)) : vazio('A agendar'), 'duplo')}
        ${campo('Responsável', `<span class="pt-resp">${avatarCarga(d, 'xs')}<span>${respTexto(d)}</span></span>`, 'duplo')}
        ${campo('Descrição da demanda', d.descricao ? `<span class="pt-desc">${esc(d.descricao)}</span>` : vazio('Sem descrição.'), 'largo')}
      </dl>`)}</div>`;
    return `
<div class="modal-content modal-m sub-ver" role="dialog" aria-modal="true" aria-labelledby="sv-tit">
  <header class="modal-header"><div><h2 class="modal-title" id="sv-tit">Subticket ${esc(s.numero)}</h2><p>As informações do subticket e da demanda a que ele pertence.</p></div>
    <button type="button" class="btn btn-icone" data-acao="fechar-modal" aria-label="Fechar">${I.fechar}</button></header>
  <div class="modal-body corpo-blocos sv-corpo">${tk}${dem}</div>
  <footer class="modal-footer">${flash('subticket')}<span class="esp"></span><button type="button" class="btn btn-outline-secondary btn-lg" data-acao="fechar-modal">Fechar</button><button type="button" class="btn btn-primary btn-lg" data-acao="sub-abrir" data-id="${d.id}">Abrir demanda</button></footer>
</div>`;
  }

  function modalConfirmar() {
    const c = E.modalDados; const erM = E.erros.motivo;
    return `
<div class="modal-content modal-p confirma ${c.perigo ? 'perigo' : c.ok ? 'ok' : ''} ${E.cfg ? 'cfg-conf' : ''} ${c.agenda ? 'conf-larga' : ''}" role="alertdialog" aria-modal="true" aria-labelledby="mc-tit" aria-describedby="mc-txt">
  <span class="conf-ico">${c.perigo ? I.triangulo : c.ok ? svg(22, '<path d="m5 12.5 4.5 4.5L19 7.5"/>', 2.4) : I.alerta}</span>
  <h2 id="mc-tit">${esc(c.titulo)}</h2>
  <p id="mc-txt">${esc(c.texto)}</p>
  ${c.senha ? `<p class="senha-tmp"><span class="mono" aria-label="Senha temporária">${esc(c.senha)}</span><button type="button" class="btn btn-icone senha-copia" data-acao="copiar-senha" data-v="${esc(c.senha)}" aria-label="Copiar a senha" title="Copiar a senha">${I.copiar}</button></p>` : ''}
  ${c.agenda ? `<div class="conf-agenda">
    <div class="campo"><label class="form-label" for="mc-ini">Data de Início</label>${campoData('mc-ini', c.agenda.ini, E.erros.agenda && !c.agenda.ini)}</div>
    <div class="campo"><label class="form-label" for="mc-fim">Data para Conclusão</label>${campoData('mc-fim', c.agenda.fim)}</div>
    <div class="campo"><label class="form-label" for="mc-hora">Hora</label>${campoHora('mc-hora', c.agenda.hora, E.erros.agendaHora)}</div>
    ${E.erros.agenda || E.erros.agendaHora ? `<span class="erro">${esc(E.erros.agenda || E.erros.agendaHora)}</span>` : ''}
  </div>` : ''}
  ${c.motivo ? `<div class="campo conf-motivo">
    <span class="rotulo-l"><label class="form-label" for="mc-motivo">Motivo</label><span class="cont" id="mc-motivo-cont">0/100</span></span>
    <textarea id="mc-motivo" data-rascunho data-cont="100" class="form-control txt" rows="2" maxlength="100" ${erM ? 'aria-invalid="true"' : ''}></textarea>
    ${erM ? `<span class="erro">${esc(erM)}</span>` : ''}
  </div>` : ''}
  ${c.soFechar ? '<div class="conf-btns um"><button type="button" class="btn btn-primary btn-lg" data-acao="fechar-modal">Fechar</button></div>' : `<div class="conf-btns"><button type="button" class="btn btn-outline-secondary btn-lg" data-acao="fechar-modal">${esc(c.voltar || 'Voltar')}</button><button type="button" class="btn btn-lg ${c.perigo ? 'btn-danger' : c.ok ? 'btn-success' : 'btn-primary'}" data-acao="confirmar">${esc(c.botao)}</button></div>`}
</div>`;
  }

  // mensagens de confirmação: aparecem dentro da tela em uso, em verde com check
  function ondeFlash() {
    if (E.modal === 'nova') return (E.modalDados && E.modalDados.sucesso) ? 'suc' : 'nova';
    if (E.modal === 'sobre' || E.modal === 'equipe' || E.modal === 'acionamento' || E.modal === 'lixeira' || E.modal === 'subticket') return E.modal;
    if (E.aberta) return 'det';
    return 'pagina';
  }
  function flash(onde) {
    if (!E.toast || ondeFlash() !== onde) return '';
    return `<span class="flash ${E.toast.alerta ? 'aviso' : ''} ${E._anim.toast ? 'anim' : ''}" role="status">${E.toast.alerta ? I.alerta : I.check}<span>${esc(E.toast.msg)}</span></span>`;
  }

  // ------------------------------------------------------------------ desenho
  const app = document.getElementById('app');
  function desenhar() {
    const foco = document.activeElement; const idFoco = foco && foco.id;
    let sel = null; try { if (idFoco && foco.selectionStart != null) sel = [foco.selectionStart, foco.selectionEnd]; } catch (e) { /* */ }
    // camadas que acabaram de abrir ganham animação; as que já estavam abertas só são redesenhadas, sem piscar
    const k = { det: E.aberta ? String(E.aberta) : '', modal: E.modal || '', suc: (E.modalDados && E.modalDados.sucesso) || '', toast: E.toast ? E.toast.id : '', destaque: E.destaque || '' };
    const ant = E._k || {};
    // card recém-aberto: apaga a bolinha e o select de empresa volta a começar vazio
    if (k.det && k.det !== ant.det) { E.ultimaEmp = ''; E.detAltDe = null; marcarVisto(); }
    E._anim = { det: !!k.det && k.det !== ant.det, modal: !!k.modal && k.modal !== ant.modal, suc: !!k.suc && k.suc !== ant.suc, toast: !!k.toast && k.toast !== ant.toast, destaque: !!k.destaque && k.destaque !== ant.destaque };
    // posição de rolagem de cada área, para nada pular depois do clique
    const rol = {};
    ['.rolagem', '.det-corpo', '.modal-camada .modal-body'].forEach((q) => { const el = document.querySelector(q); if (el) rol[q] = el.scrollTop; });
    const mesmaTela = ant.det === k.det && ant.aba === E.aba && (ant.modal === k.modal || !!E.cfg);
    // preserva o que a pessoa está digitando quando a tela é redesenhada (ex.: um aviso aparece)
    const chave = (E.aberta || '') + '|' + E.aba + '|' + (E.aberta ? '' : (E.modal || ''));
    const rasc = {};
    if (!E.limparRascunho && E.chaveRasc === chave) {
      app.querySelectorAll('[data-rascunho]').forEach((el) => { rasc[el.id] = el.type === 'checkbox' ? el.checked : el.value; });
      app.querySelectorAll('input[type=radio]:checked').forEach((el) => { rasc['radio:' + el.name] = el.value; });
    }
    app.innerHTML = `<div class="moldura">${telaTopo()}${telaPainel()}<footer class="rodape"><button type="button" class="credito" data-acao="sobre">© 2026 DITIC-DSUP | Tribunal de Justiça - RS</button></footer></div>${telaDetalhe()}${telaModal()}`;
    Object.keys(rasc).forEach((k) => {
      if (k.startsWith('radio:')) { const r = app.querySelector(`input[name="${k.slice(6)}"][value="${rasc[k]}"]`); if (r) r.checked = true; return; }
      const el = document.getElementById(k); if (el) {
        if (el.type === 'checkbox') el.checked = rasc[k]; else el.value = rasc[k];
        if (el.dataset.cont) { const c = document.getElementById(k + '-cont'); if (c) c.textContent = el.value.length + '/' + el.dataset.cont; }
      }
    });
    moverDetalhe();
    trocarFinalidade(); ajustarMetro(); atualizaConfig(); atualizaTransf(); filtrarLocais(); ajustaMenus(); ajustaPostits(); ajustaTextos(); if (CAL) desenharCal(); alturaDetalhe(); mostrarAbaAtiva();
    E.chaveRasc = chave; E.limparRascunho = false; E.recemTk = false; k.aba = E.aba; E._k = k;
    Object.keys(rol).forEach((q) => { const el = document.querySelector(q); if (el && (q === '.rolagem' ? !E.zerarLista : mesmaTela)) el.scrollTop = rol[q]; });
    E.zerarLista = false;
    document.body.classList.toggle('modal-open', !!(E.aberta || E.modal));
    if (idFoco) {
      const el = document.getElementById(idFoco);
      if (el) { el.focus({ preventScroll: true }); if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* */ } }
    }
  }
  let tToast, tDestaque;
  function aviso(msg, alerta) {
    E.toast = { msg, alerta, id: Date.now() + Math.random() }; clearTimeout(tToast);
    tToast = setTimeout(() => { E.toast = null; document.querySelectorAll('.flash').forEach((t) => { t.classList.add('sai'); setTimeout(() => t.remove(), 250); }); }, 4000);
  }
  function destacar(id) {
    E.destaque = id; clearTimeout(tDestaque);
    tDestaque = setTimeout(() => { E.destaque = null; document.querySelectorAll('.linha-dem.destaque').forEach((c) => c.classList.remove('destaque')); }, 6000);
  }
  function marcarSujo() {
    if (E.sujo) return; E.sujo = true;
    const b = document.getElementById('btn-salvar'); if (b) b.disabled = false;
    const t = document.getElementById('sujo-txt'); if (t) t.hidden = false;
  }
  // pergunta antes de perder alterações não salvas nos detalhes ou nos subtickets
  function guardar(fn) {
    if ((E.sujo && E.aberta && E.aba === 'dados') || temSubRasc()) {
      E.modal = 'confirmar';
      E.modalDados = { titulo: 'Descartar Alterações?', texto: temSubRasc() ? 'Você mudou subtickets desta demanda e ainda não salvou.' : 'Você mudou os detalhes desta demanda e ainda não salvou.', botao: 'Descartar', perigo: true,
        acao: () => { E.sujo = false; E.subRasc = {}; E.subDesc = {}; E.limparRascunho = true; fn(); } };
      desenhar(); return;
    }
    E.sujo = false; fn();
  }
  // subtickets: rascunho por número ({ servico, quantidade, metro }), aplicado por cima do que está salvo
  const temSubRasc = () => Object.keys(E.subRasc).length > 0;
  function comRascunho(s) {
    const r = E.subRasc[s.numero]; if (!r) return s;
    const x = Object.assign({}, s);
    if ('servico' in r) x.finalidade = r.servico || null;
    if ('quantidade' in r) x.quantidade = Number(r.quantidade);
    if ('metro' in r) x.metro = r.metro ? Number(r.metro) : null;
    if ('descricao' in r) x.descricao = r.descricao;
    if (!usaMetro(x.empresa, x.finalidade)) x.metro = null;
    return x;
  }
  // grava o rascunho: um pedido por campo alterado; o servidor registra cada mudança no histórico
  async function salvarSubtickets(d) {
    for (const [numero, r] of Object.entries(E.subRasc)) {
      if (!d.subtickets.some((x) => x.numero === numero)) continue;
      for (const campo of ['servico', 'quantidade', 'metro', 'descricao', 'numero']) {
        if (!(campo in r)) continue;
        if (campo === 'metro' && 'servico' in r && !usaMetro(d.subtickets.find((x) => x.numero === numero).empresa, r.servico)) continue;
        trocarDemanda((await api('PATCH', 'mudancas/' + d.id + '/subtickets/' + numero, { campo, valor: String(r[campo] || '') })).demanda);
      }
      delete E.subRasc[numero];
    }
    E.subRasc = {}; E.subDesc = {}; E.manterRolagem = true;
    aviso('Subtickets atualizados.'); desenhar();
  }
  function irPara(id) {
    // leva a lista até a folha onde a demanda está
    const ls = visiveis(); const i = ls.findIndex((d) => d.id === id);
    if (i >= 0) E.folha = Math.floor(i / porFolha()) + 1;
  }

  // ------------------------------------------------------------------ status (as regras valem no servidor; a tela só orienta)
  function irAba(id, aba, foco, msg) {
    E.aberta = id; E.aba = aba; E.sujo = false; E.menu = null; E.erros = {};
    if (msg) aviso(msg, true);
    desenhar(); const el = foco && document.getElementById(foco); if (el) el.focus();
  }
  // Em atendimento e Para validação nunca são escolhidos à mão, mudam sozinhos pela data; a Acionada pode voltar para
  // Pendente (acionamento por engano); cancelar fica só em Mais ações (administrador); Concluída e Cancelada são finais
  const FINAIS = ['concluida', 'cancelada'];
  // Marcar como Acionada: a janela de confirmação traz o agendamento (Data de Início obrigatória; conclusão e hora
  // opcionais), já preenchido com o que está gravado; datas e status gravam juntos no servidor
  function pedirAcionamento(d) {
    if (d.situacao !== 'nova' || !d.ticketPrincipal) return;
    guardar(() => {
      E.modal = 'confirmar'; E.erros = {};
      E.modalDados = { titulo: 'Marcar Como Acionada?', texto: 'Confirme o Agendamento. A demanda passa para Acionada e a mudança fica registrada no histórico.', botao: 'Marcar como Acionada',
        agenda: { ini: d.inicio || '', fim: d.fim && d.fim !== d.inicio ? d.fim : '', hora: d.hora || '' },
        acao: (a) => acao(() => acionarDemanda(d, a)) };
      desenhar();
    });
  }
  async function acionarDemanda(d, a) {
    const x = trocarDemanda((await api('PATCH', 'mudancas/' + d.id + '/situacao', { situacao: 'acionada', inicio: a.inicio, fim: a.fim || '', hora: a.hora || '' })).demanda);
    E.sujo = false; E.limparRascunho = true;
    // agendada para hoje ou período já encerrado (demanda antiga): o servidor já levou adiante, com o mesmo responsável
    aviso(x.situacao === 'pendente' ? 'Demanda acionada; como o período já terminou, foi para Para Validação.'
      : x.situacao === 'atendimento' ? 'Demanda acionada e já Em Atendimento.' : 'Status alterado para Acionada.');
    destacar(d.id); desenhar();
  }
  // Voltar para Pendente (acionamento por engano), com confirmação: tickets e datas continuam
  function pedirVoltaPendente(d) {
    if (d.situacao !== 'acionada') return;
    guardar(() => {
      E.modal = 'confirmar'; E.erros = {};
      E.modalDados = { titulo: 'Voltar Para Pendente?', texto: 'O acionamento é desfeito e a demanda volta para Pendente. Tickets, subtickets e datas continuam. A mudança fica registrada no histórico.', botao: 'Voltar para Pendente',
        acao: () => acao(() => mudarSituacao(d, { situacao: 'nova' }, 'Acionamento desfeito: a demanda voltou para Pendente.')) };
      desenhar();
    });
  }
  function somarDias(iso, n) { const x = new Date(iso + 'T12:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); }
  // à direita das abas, o próximo passo manual da etapa, sempre com janela de confirmação: Pendente → "Marcar como
  // Acionada" (amarelo; esmaecido sem o ticket principal), Acionada → "Voltar para Pendente" (branco) e Para Validação →
  // "Concluir demanda" (verde). Em Atendimento, Concluída e Cancelada não têm botão. O status fica no selo ao lado do título.
  function statusBarra(d) {
    let acao = '';
    if (!E.usuario) { /* consulta sem login: nada à direita das abas */ }
    else if (d.situacao === 'pendente') acao = `<button type="button" class="btn st-acao st-concluir" data-acao="concluir-dem" data-id="${d.id}">${I.check}Concluir demanda</button>`;
    else if (d.situacao === 'nova' && !d.ticketPrincipal) {
      // sem ticket principal não há acionamento: o botão fica esmaecido (a dica explica o que falta)
      acao = `<span class="st-bloq" title="Registre o ticket principal na aba Tickets para marcar como Acionada"><button type="button" class="btn st-acao st-acionar" disabled aria-describedby="st-bloq-dica">Marcar como Acionada</button><span id="st-bloq-dica" class="visually-hidden">Registre o ticket principal na aba Tickets para marcar como Acionada.</span></span>`;
    } else if (d.situacao === 'nova') acao = `<button type="button" class="btn st-acao st-acionar" data-acao="acionar-dem" data-id="${d.id}">Marcar como Acionada</button>`;
    else if (d.situacao === 'acionada') acao = `<button type="button" class="btn st-acao" data-acao="pendente-dem" data-id="${d.id}">Voltar para Pendente</button>`;
    return `<div class="st-trilha" data-sit="${esc(d.situacao)}">${acao}</div>`;
  }
  // selo do status ao lado do nome do foro, o mesmo do post-it
  const seloStatus = (d) => `<span class="badge selo det-selo">${d.situacao === 'cancelada' ? I.cadeadoP : ''}${esc(sit(d.situacao).um)}</span>`;

  // botão Concluir demanda (só em Para validação, para qualquer pessoa), com confirmação
  function pedirConclusao(d) {
    if (d.situacao !== 'pendente') return;
    if (!d.ticketPrincipal) { irAba(d.id, 'tickets', 't-principal', 'Para concluir, registre antes o ticket principal.'); return; }
    E.modal = 'confirmar';
    E.modalDados = { titulo: 'Concluir Esta Demanda?', texto: 'A demanda passa para Concluída e fica com o setor, sem atribuição. Essa ação não pode ser desfeita e fica registrada no histórico.', botao: 'Concluir demanda', ok: true, acao: () => acao(() => mudarSituacao(d, { situacao: 'concluida' }, 'Demanda ' + num4(d.id) + ' concluída.')) };
    desenhar();
  }
  // concluir (técnico ou administrador) ou cancelar com motivo (administrador): a demanda fica somente leitura
  async function mudarSituacao(d, corpo, msg) {
    trocarDemanda((await api('PATCH', 'mudancas/' + d.id + '/situacao', corpo)).demanda);
    E.sujo = false; E.editTk = false; E.limparRascunho = true;
    destacar(d.id); aviso(msg); desenhar();
  }

  // só o que está cadastrado: o ticket principal (se houver) e as empresas que têm subtickets, na ordem das empresas
  function textoTickets(d) {
    const p = d.ticketPrincipal ? ['Ticket: ' + d.ticketPrincipal] : [];
    nomesEmpresas().forEach((e) => { const ls = d.subtickets.filter((s) => s.empresa === e); if (ls.length) p.push(e + ': ' + ls.map((s) => s.numero).join(' / ')); });
    return p.join('\t');
  }
  // a área de transferência moderna só existe em https ou localhost; pelo endereço da rede (http://IP:8088) usa o
  // caminho antigo, com um campo escondido e o comando de copiar do navegador
  function copiarTexto(texto) {
    const antigo = () => new Promise((ok, erro) => {
      const ta = document.createElement('textarea');
      ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      const foco = document.activeElement; document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, texto.length);
      let feito = false; try { feito = document.execCommand('copy'); } catch (e) { feito = false; }
      ta.remove(); if (foco && foco.focus) foco.focus();
      if (feito) ok(); else erro(new Error('cópia recusada'));
    });
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto).catch(antigo);
    return antigo();
  }
  function copiar(texto, msg) {
    copiarTexto(texto).then(() => { aviso(msg || 'Copiado.'); desenhar(); }, () => { aviso('Não foi possível copiar. Selecione o texto e use Ctrl+C.', true); desenhar(); });
  }

  // ------------------------------------------------------------------ formulários
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  // valida na tela o que dá para conferir aqui (o servidor confere tudo de novo) e envia
  async function enviar(form) {
    const tipo = form.dataset.form;
    const d = demanda(E.aberta);
    E.erros = {};
    if (tipo === 'dados' && d) {
      // salvar com Enter deixa o foco no campo: ele sai antes do envio, para o aviso de "não salvo" não voltar depois
      if (form.contains(document.activeElement)) document.activeElement.blur();
      // qualquer pessoa edita a demanda em aberto, em qualquer etapa; tudo fica no histórico
      const sei = val('f-sei'); const ini = dataISO('f-ini'); const fim = dataISO('f-fim'); const hora = horaVal('f-hora');
      if (sei && !RE_SEI.test(sei)) E.erros.sei = 'Número incompleto. O formato é 8.AAAA.NNNN/NNNNNN-D.';
      const local = localDaLista(val('f-local')); if (!local) E.erros.local = MSG_LOCAL;
      const ed = erroDatas(ini, fim); if (ed) E.erros.data = ed;
      // depois de acionada, a demanda não perde a Data de Início
      else if (d.situacao !== 'nova' && !ini) E.erros.data = 'Depois de acionada, a demanda precisa ter Data de Início.';
      // acionada não vai para o passado (cairia direto em Para validação)
      else if (d.situacao === 'acionada' && (fim || ini) < hojeISO()) E.erros.data = 'Em demanda acionada, o agendamento não pode estar no passado.';
      // Em Atendimento e Para Validação aceitam datas novas: remarcada, a demanda volta para Acionada ou Em Atendimento
      if (hora === null) E.erros.hora = 'Hora inválida. Use hh:mm, de 00:00 a 23:59.';
      if (Object.keys(E.erros).length) { desenhar(); return; }
      const r = await api('PUT', 'mudancas/' + d.id, { sei, comarca: local, descricao: val('f-desc'), responsavel: val('f-resp'), inicio: ini, fim, hora, informacoes: val('f-info'), complexidade: val('f-cx') });
      const antes = d.situacao;
      const x = trocarDemanda(r.demanda);
      E.limparRascunho = true; E.sujo = false;
      const remarcada = x.situacao !== antes && ['acionada', 'atendimento'].includes(x.situacao)
        ? ' Agendamento remarcado: a demanda voltou para ' + sit(x.situacao).nome + '.' : '';
      aviso('Alterações salvas.' + remarcada + (r.atencao ? ' ' + r.atencao : ''), !!r.atencao); desenhar(); return;
    }
    if (tipo === 'principal' && d) {
      const bruto = val('t-principal'); const n = bruto.replace(/\D/g, '');
      if (!n) { E.erros.principal = 'Informe o número do ticket.'; desenhar(); return; }
      if (!/^\d{7}$/.test(n)) { E.erros.principal = 'O número do ticket tem 7 dígitos.'; desenhar(); return; }
      if ((d.ticketPrincipal || '') === n) { E.editTk = false; desenhar(); return; }
      const r = await api('PUT', 'mudancas/' + d.id + '/ticket', { numero: n });
      const x = trocarDemanda(r.demanda);
      E.editTk = false; E.recemTk = true; E.limparRascunho = true;
      aviso((x.situacao === 'nova' ? 'Ticket ' + n + ' registrado. Agora a demanda pode ser marcada como acionada.' : 'Ticket ' + n + ' registrado.') + (r.atencao ? ' ' + r.atencao : ''), !!r.atencao);
      desenhar(); return;
    }
    if (tipo === 'sub' && d) {
      const emp = val('n-emp'); const fin = val('n-fin');
      const erro = (msg, campo, foco) => { E.erros.sub = msg; if (campo) E.erros[campo] = true; E.ultimaEmp = emp; desenhar(); const el = document.getElementById(foco); if (el) el.focus(); };
      if (!emp) { erro('Escolha a empresa.', 'emp', 'n-emp'); return; }
      // um ou mais números separados por barra, vírgula ou espaço; cada um com exatamente 7 dígitos
      const nums = val('n-num').split(/\D+/).filter(Boolean);
      if (!nums.length || nums.some((x) => x.length !== 7)) { erro(nums.length ? 'Cada número de ticket tem 7 dígitos.' : 'Informe ao menos um número de ticket (7 dígitos).', '', 'n-num'); return; }
      if (!fin) { erro('Escolha o serviço do subticket.', 'fin', 'n-fin'); return; }
      const qtd = parseInt(val('n-qtd'), 10);
      if (!(qtd >= 1 && qtd <= 999)) { erro('Informe a quantidade de serviços (1 a 999).', 'qtd', 'n-qtd'); return; }
      // metro linear: só WECOM em Infraestrutura, opcional e inteiro
      const metroTxt = usaMetro(emp, fin) ? val('n-metro') : ''; const metro = metroTxt ? Number(metroTxt) : null;
      if (metroTxt && !(Number.isInteger(metro) && metro >= 1 && metro <= 9999)) { erro('Informe o metro linear em número inteiro (1 a 9999).', 'metro', 'n-metro'); return; }
      let r;
      try { r = await api('POST', 'mudancas/' + d.id + '/subtickets', { empresa: emp, numeros: nums.join(' '), servico: fin, quantidade: qtd, metro, descricao: val('n-sdesc') }); } catch (e) {
        if (e instanceof ErroApi && e.status === 409) { erro(e.message, '', 'n-num'); aviso(e.message, true); desenhar(); return; }
        throw e;
      }
      trocarDemanda(r.demanda);
      // a faixa de inclusão continua aberta para incluir outros em seguida
      E.ultimaEmp = ''; E.manterRolagem = true; E.limparRascunho = true; E.incSub = true;
      const n = r.incluidos;
      aviso((n ? (n > 1 ? n + ' subtickets incluídos.' : 'Subticket incluído.') : 'Esses tickets já estavam na lista.') + (r.atencao ? ' ' + r.atencao : ''), !n || !!r.atencao);
      desenhar(); const el = document.getElementById('n-num'); if (el) el.focus(); return;
    }
    if (tipo === 'config') { cfgPedirSalvar(); return; }
    if (tipo === 'nota' && d) {
      const t = val('h-nota'); if (!t) return;
      trocarDemanda((await api('POST', 'mudancas/' + d.id + '/historico', { texto: t })).demanda);
      E.limparRascunho = true; aviso('Andamento registrado.'); desenhar(); return;
    }
    if (tipo === 'equipe-add') {
      const nome = val('eq-nome').replace(/\s+/g, ' '); const login = val('eq-login').toLowerCase();
      const cor = (form.querySelector('input[name="eq-cor"]:checked') || {}).value || proximaCor();
      if (!nome) { E.erros.eqAdd = 'Informe o nome.'; desenhar(); return; }
      if (!login) { E.erros.eqAdd = 'Informe o usuário da rede.'; desenhar(); return; }
      const r = await api('POST', 'equipe', { nome, login, cor });
      aplicarPessoas(await api('GET', 'pessoas'));
      E.limparRascunho = true; mostrarSenha('Conta Criada', r); return;
    }
    if (tipo === 'equipe-edit') {
      const nome = val('ed-nome').replace(/\s+/g, ' ');
      if (!nome) { E.erros.eqEdit = 'Informe o nome.'; desenhar(); return; }
      const u = await api('PUT', 'equipe/' + form.dataset.id, { nome, cor: (form.querySelector('input[name="ed-cor"]:checked') || {}).value });
      aplicarPessoas(await api('GET', 'pessoas'));
      E.modalDados = {}; E.limparRascunho = true; aviso('Dados de ' + u.curto + ' atualizados.'); desenhar(); return;
    }
    if (tipo === 'equipe-transf') {
      const t = E.modalDados.transf; const para = val('tr-dest');
      const ids = [...form.querySelectorAll('input[name="tr-d"]:checked')].map((x) => Number(x.value));
      t.marcadas = ids; t.para = para;
      if (!para && (ids.length || !t.desativar)) { E.erros.transf = 'Escolha para quem transferir.'; desenhar(); return; }
      if (!ids.length && !t.desativar) { E.erros.transf = 'Marque ao menos uma demanda.'; desenhar(); return; }
      const de = usr(t.de);
      const r = await api('POST', 'equipe/' + t.de + '/transferir', { para, demandas: ids, desativar: !!t.desativar });
      await recarregar();
      if (E.filtroResp === t.de && t.desativar) E.filtroResp = '';
      E.modalDados = {}; E.limparRascunho = true;
      aviso((r.transferidas ? r.transferidas + (r.transferidas === 1 ? ' demanda transferida' : ' demandas transferidas') : 'Nenhuma demanda transferida') + (r.paraCoordenador ? '; ' + r.paraCoordenador + (r.paraCoordenador === 1 ? ' foi' : ' foram') + ' para o Administrador' : '') + (t.desativar ? '; ' + de.curto + ' excluído(a) da equipe.' : '.'));
      desenhar(); return;
    }
    if (tipo === 'login') {
      const usuario = val('l-usr'); const senha = document.getElementById('l-sen').value;
      if (!usuario || !senha) { E.erros.login = !usuario ? 'Informe o usuário.' : 'Informe a senha.'; E.modalDados = Object.assign(E.modalDados || {}, { usr: usuario }); desenhar(); return; }
      try {
        await iniciarSessao(await api('POST', 'login', { usuario, senha }), senha);
      } catch (e) {
        if (!(e instanceof ErroApi)) throw e;
        E.erros.login = e.message; E.modalDados = Object.assign(E.modalDados || {}, { usr: usuario }); E.limparRascunho = true; desenhar(); focar('l-sen');
      }
      return;
    }
    if (tipo === 'senha') {
      const m = E.modalDados || {}; const atual = m.atual || document.getElementById('s-atual').value;
      const nova = document.getElementById('s-nova').value; const conf = document.getElementById('s-conf').value;
      const erro = !atual ? 'Informe a senha atual.' : nova.length < 8 ? 'A nova senha precisa ter pelo menos 8 caracteres.' : nova !== conf ? 'As senhas não são iguais.' : nova === atual ? 'A nova senha precisa ser diferente da senha atual.' : '';
      if (erro) { E.erros.senha = erro; desenhar(); focar('s-nova'); return; }
      try {
        await iniciarSessao(await api('POST', 'conta/senha', { atual, nova }));
        aviso('Senha criada. Você entrou no sistema.'); desenhar();
      } catch (e) {
        if (!(e instanceof ErroApi) || e.status === 401) throw e;
        E.erros.senha = e.message; if (e.message.includes('atual')) E.modalDados = {}; desenhar();
      }
      return;
    }
    if (tipo === 'pedido') {
      const nome = val('pa-nome'); const login = val('pa-usr').toLowerCase();
      if (!nome || !login) { E.erros.pedido = !nome ? 'Informe o nome.' : 'Informe o usuário da rede.'; desenhar(); return; }
      try {
        await api('POST', 'acesso/solicitar', { nome, login });
        E.modalDados = { pedir: true, enviado: true }; desenhar();
      } catch (e) {
        if (!(e instanceof ErroApi)) throw e;
        E.erros.pedido = e.message; desenhar();
      }
      return;
    }
    if (tipo === 'nova') {
      if (E.modalDados && E.modalDados.sucesso) return;
      const semSei = document.getElementById('n-semsei').checked;
      const r = form.querySelector('input[name="n-resp"]:checked');
      const v = { sei: semSei ? '' : val('n-sei'), semSei, comarca: cidade(val('n-local')), descricao: val('n-desc'), responsavel: r ? r.value : '', complexidade: val('n-cx'), inicio: dataISO('n-ini'), fim: dataISO('n-fim'), hora: horaVal('n-hora') };
      E.modalDados = v;
      if (!semSei && !v.sei) E.erros.sei = 'Informe o número do expediente ou marque “Demanda fora do SEI”.';
      else if (!semSei && !RE_SEI.test(v.sei)) E.erros.sei = 'Número incompleto. O formato é 8.AAAA.NNNN/NNNNNN-D.';
      if (!v.comarca) E.erros.local = 'Informe a comarca ou o prédio.';
      else if (!localDaLista(v.comarca)) E.erros.local = MSG_LOCAL;
      else v.comarca = localDaLista(v.comarca);
      if (!v.descricao) E.erros.desc = 'Descreva a demanda.';
      if (!v.responsavel) E.erros.resp = ativos().length ? 'Escolha o técnico responsável.' : 'Cadastre um técnico em Equipe antes de incluir a demanda.';
      const ed = erroDatas(v.inicio, v.fim); if (ed) E.erros.data = ed;
      if (v.hora === null) E.erros.hora = 'Hora inválida. Use hh:mm, de 00:00 a 23:59.';
      if (v.inicio === null) v.inicio = ''; if (v.fim === null) v.fim = ''; if (v.hora === null) v.hora = val('n-hora');
      if (Object.keys(E.erros).length) { E.limparRascunho = true; desenhar(); const pri = form.querySelector('[aria-invalid="true"]'); if (pri) (pri.matches('[role="radiogroup"]') ? pri.querySelector('input') : pri).focus(); return; }
      const res = await api('POST', 'mudancas', { sei: v.sei, comarca: v.comarca, descricao: v.descricao, responsavel: v.responsavel, complexidade: v.complexidade, inicio: v.inicio, fim: v.fim, hora: v.hora });
      const nova = trocarDemanda(res.demanda);
      if (!E.sitAtivas.has('nova')) E.sitAtivas = new Set(ABERTAS);
      irPara(nova.id); destacar(nova.id);
      E.modalDados = { sucesso: nova.id, atencao: res.atencao };
      desenhar();
    }
  }

  // ------------------------------------------------------------------ eventos
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-form]'); if (!f) return; ev.preventDefault();
    const tf = f.dataset.form;
    if (tf === 'config' || tf.startsWith('equipe')) { if (precisaGestor()) return; }
    else if (['dados', 'principal', 'sub'].includes(tf) && precisaEditar(demanda(E.aberta))) return;
    acao(() => enviar(f));
  });

  // o +/- da descrição do subticket não tira o foco do campo (senão o redesenho engoliria o clique)
  document.addEventListener('mousedown', (ev) => { if (ev.target.closest && ev.target.closest('[data-acao=sub-desc]')) ev.preventDefault(); });
  document.addEventListener('click', (ev) => {
    if (CAL && !ev.target.closest('#cal-pop') && !ev.target.closest('.data-btn')) fecharCal();
    const cal = ev.target.closest('#cal-pop [data-acao], .data-btn[data-acao]');
    if (cal) {
      const ac = cal.dataset.acao; const vv = cal.dataset.v;
      if (ac === 'cal-abrir') { if (CAL && CAL.id === vv) fecharCal(); else abrirCal(vv); }
      else if (ac === 'cal-mes') { CAL.mes += Number(vv); if (CAL.mes < 0) { CAL.mes = 11; CAL.ano--; } if (CAL.mes > 11) { CAL.mes = 0; CAL.ano++; } desenharCal(); }
      else if (ac === 'cal-dia') escolherData(vv);
      else if (ac === 'cal-hoje') escolherData(hojeISO());
      else if (ac === 'cal-limpar') escolherData('');
      return;
    }
    if (ev.target.closest('#cal-pop')) return;
    const alvo = ev.target.closest('[data-acao]'); if (!alvo) { if (E.menu && !ev.target.closest('.dropdown-menu')) { E.menu = null; desenhar(); } return; }
    const a = alvo.dataset.acao; const id = alvo.dataset.id ? Number(alvo.dataset.id) : null; const v = alvo.dataset.v;
    // clicar fora do modal não fecha nada; só recolhe um menu que esteja aberto
    if (a === 'fundo-modal') { if (E.menu) { E.menu = null; desenhar(); } return; }
    if (a !== 'menu-mais' && a !== 'resp-pop' && a !== 'local-pop' && a !== 'periodo-pop' && a !== 'periodo-aplicar' && a !== 'menu-conta' && E.menu) E.menu = null;
    // o técnico faz tudo nas demandas (criar, editar, acionar, gerar textos e PDF, concluir); estas ficam com o administrador
    const SO_GESTOR = ['cancelar', 'excluir', 'equipe', 'lixeira', 'restaurar', 'config', 'eq-editar', 'eq-transferir', 'eq-excluir', 'eq-reativar', 'eq-senha', 'sol-aprovar', 'sol-recusar'];
    const EDITA = ['sub-del', 'tk-alterar'];
    if (SO_GESTOR.includes(a) && precisaGestor()) return;
    if (EDITA.includes(a) && precisaEditar(demanda(E.aberta))) return;
    const d = demanda(E.aberta);
    switch (a) {
      case 'inicio': E.aberta = null; window.scrollTo(0, 0); desenhar(); break;
      case 'menu-conta': E.menu = E.menu === 'conta' ? null : 'conta'; desenhar(); break;
      case 'ver-senha': { const el = document.getElementById('l-sen'); if (el) { el.type = el.type === 'password' ? 'text' : 'password'; alvo.setAttribute('aria-label', el.type === 'password' ? 'Mostrar senha' : 'Ocultar senha'); } break; }
      case 'esqueci-senha': E.modalDados = Object.assign({}, E.modalDados, { esqueci: !(E.modalDados && E.modalDados.esqueci) }); desenhar(); break;
      case 'pedir-acesso': E.modalDados = { pedir: true }; E.erros = {}; E.limparRascunho = true; desenhar(); focar('pa-nome'); break;
      case 'pedir-voltar': abrirLogin(); break;
      case 'login': abrirLogin(); break;
      case 'sair': acao(async () => { await api('POST', 'logout'); await sairDaSessao(); aviso('Você saiu da conta.'); desenhar(); }); break;
      case 'eq-editar': E.modalDados = { editar: v }; E.erros = {}; E.limparRascunho = true; desenhar(); { const el = document.getElementById('ed-nome'); if (el) { el.focus(); el.select(); } } break;
      case 'eq-cancelar': E.modalDados = {}; E.erros = {}; E.limparRascunho = true; desenhar(); break;
      case 'eq-transferir': E.modalDados = { transf: { de: v } }; E.erros = {}; E.limparRascunho = true; desenhar(); break;
      case 'eq-voltar': E.modalDados = {}; E.erros = {}; E.limparRascunho = true; desenhar(); break;
      case 'eq-excluir': {
        // com demandas em aberto, primeiro escolhe quem assume; a exclusão vem junto com a transferência
        const u = usr(v);
        if (abertasDe(v).length) { E.modalDados = { transf: { de: v, desativar: true } }; E.erros = {}; E.limparRascunho = true; desenhar(); break; }
        E.modal = 'confirmar';
        E.modalDados = { titulo: 'Excluir ' + u.curto + '?', texto: u.nome + ' deixa de entrar no sistema e sai da equipe. Se já participou de alguma demanda, o nome continua no histórico.', botao: 'Excluir', voltarPara: 'equipe',
          acao: () => acao(async () => {
            const r = await api('POST', 'equipe/' + v + '/excluir');
            aplicarPessoas(await api('GET', 'pessoas'));
            E.modal = 'equipe'; E.modalDados = {};
            aviso(r.nome + (r.apagada ? ' excluído(a) da equipe.' : ' excluído(a) da equipe. O nome fica no histórico das demandas.')); desenhar();
          }) };
        desenhar(); break;
      }
      case 'eq-reativar': { const u = usr(v); acao(async () => { await api('POST', 'equipe/' + v + '/reativar'); aplicarPessoas(await api('GET', 'pessoas')); aviso(u.curto + ' reativado(a).'); desenhar(); }); break; }
      case 'eq-senha': {
        const u = usr(v);
        E.modal = 'confirmar';
        E.modalDados = { titulo: 'Redefinir a Senha?', texto: 'Será gerada uma senha temporária para ' + u.nome + ', válida por 24 horas. A senha atual deixa de valer e a pessoa sai do sistema onde estiver conectada.', botao: 'Redefinir senha', voltarPara: 'equipe',
          acao: () => acao(async () => { mostrarSenha('Senha Redefinida', await api('POST', 'equipe/' + v + '/redefinir-senha')); }) };
        desenhar(); break;
      }
      case 'sol-aprovar': acao(async () => {
        const r = await api('POST', 'acesso/solicitacoes/' + id + '/aprovar', { cor: proximaCor() });
        aplicarPessoas(await api('GET', 'pessoas')); await carregarCoordenador();
        mostrarSenha('Acesso Aprovado', r);
      }); break;
      case 'sol-recusar': acao(async () => { await api('POST', 'acesso/solicitacoes/' + id + '/recusar'); await carregarCoordenador(); aviso('Pedido de acesso recusado.'); desenhar(); }); break;
      case 'tr-todas': {
        const cbs = [...document.querySelectorAll('input[name="tr-d"]')]; const todas = cbs.every((c) => c.checked);
        cbs.forEach((c) => { c.checked = !todas; }); alvo.textContent = todas ? 'Marcar todas' : 'Desmarcar todas'; atualizaTransf(); break;
      }
      case 'equipe': E.menu = null; E.modal = 'equipe'; E.modalDados = {}; E.erros = {}; E.limparRascunho = true; desenhar();
        acao(async () => { aplicarPessoas(await api('GET', 'pessoas')); await carregarCoordenador(); if (E.modal === 'equipe') desenhar(); }); break;
      case 'nova': if (!E.usuario) { abrirLogin('Entre com o seu usuário para incluir uma demanda.'); break; } E.modal = 'nova'; E.modalDados = null; E.erros = {}; E.limparRascunho = true; desenhar(); focar('n-sei'); break;
      case 'incluir-outra': E.modalDados = null; E.erros = {}; E.limparRascunho = true; desenhar(); focar('n-sei'); break;
      case 'abrir-nova': E.modal = null; E.modalDados = null; abrirCard(id).then(() => { E.aba = 'tickets'; desenhar(); focar('t-principal'); }); break;
      case 'ordenar': {
        const dir = alvo.dataset.dir;
        if (dir) { E.ordCol = v; E.ordDir = dir; }
        else if (E.ordCol === v) E.ordDir = E.ordDir === 'asc' ? 'desc' : 'asc';
        else { E.ordCol = v; E.ordDir = v === 'ag' ? 'desc' : 'asc'; }
        E.folha = 1; E.zerarLista = true; desenhar(); break;
      }
      case 'resp-pop': E.menu = E.menu === 'resp' ? null : 'resp'; desenhar(); break;
      case 'local-pop': E.menu = E.menu === 'local' ? null : 'local'; E.localQ = ''; desenhar(); { const q = document.getElementById('f-local-q'); if (q) q.focus(); } break;
      case 'local-escolher': E.filtroLocal = v || ''; E.menu = null; E.localQ = ''; E.folha = 1; desenhar(); break;
      case 'vista': if (E.vista !== v) { const prim = (E.folha - 1) * porFolha(); E.vista = v; E.folha = Math.floor(prim / porFolha()) + 1; E.zerarLista = true; guardarPreferencias(); desenhar(); } break;
      case 'resp-escolher': E.filtroResp = v || ''; E.menu = null; E.folha = 1; desenhar(); break;
      case 'menu-mais': E.menu = E.menu === 'mais' ? null : 'mais'; desenhar(); break;
      case 'ajuda': E.menu = null; E.modal = 'ajuda'; E.modalDados = null; desenhar(); break;
      // subticket achado pela pesquisa da lista: abre as informações dele; dali, o card da demanda
      case 'ver-sub': E.menu = null; E.modal = 'subticket'; E.modalDados = { id, numero: v }; desenhar(); break;
      case 'sub-abrir': E.modal = null; E.modalDados = null; abrirCard(id); break;
      case 'aj-ir': { const s = document.getElementById('aj-' + v); const c = document.querySelector('.ajuda .modal-body'); if (s && c) c.scrollTo({ top: s.offsetTop - c.offsetTop - 24, behavior: 'smooth' }); } break;
      case 'sobre': E.modal = 'sobre'; E.modalDados = null; E.sobreRev = false; E.sobreAlt = 0; desenhar(); break;
      case 'sobre-rev': {
        // as revisões abrem na mesma altura das informações (a lista rola por dentro); o modal não cresce
        const m = document.querySelector('.sobre-sis'); if (m && !E.sobreAlt) E.sobreAlt = m.offsetHeight;
        E.sobreRev = !E.sobreRev; desenhar();
      } { const c = document.querySelector('.sobre-sis .modal-body'); if (c) c.scrollTop = 0; } break;
      // abas: Todas, Em aberto ou uma situação por vez
      case 'sit-aba': E.folha = 1;
        E.sitAtivas = new Set(v === 'todas' ? SITUACOES.map((x) => x.id) : v === 'abertas' ? ABERTAS : [v]);
        guardarPreferencias(); desenhar(); break;
      case 'limpar': E.folha = 1; E.busca = ''; E.filtroResp = ''; E.filtroLocal = ''; E.periodo = null; desenhar(); break;
      case 'comigo': E.filtroResp = E.filtroResp === meuResp() ? '' : meuResp(); E.folha = 1; desenhar(); break;
      case 'periodo-pop': E.menu = E.menu === 'periodo' ? null : 'periodo'; E.erros = {}; E.limparRascunho = true; desenhar(); break;
      case 'periodo-atalho': E.periodo = atalhoPeriodo(v); E.menu = null; E.erros = {}; E.folha = 1; E.limparRascunho = true; desenhar(); break;
      case 'periodo-limpar': E.periodo = null; E.menu = null; E.erros = {}; E.folha = 1; E.limparRascunho = true; desenhar(); break;
      case 'periodo-aplicar': {
        const de = dataISO('per-de'); const ate = dataISO('per-ate');
        if (de === null || ate === null) { E.menu = 'periodo'; E.erros = { periodo: 'Data inválida. Use dd/mm/aaaa ou escolha no calendário.' }; desenhar(); break; }
        if (de && ate && ate < de) { E.menu = 'periodo'; E.erros = { periodo: 'A data final não pode ser antes da inicial.' }; desenhar(); break; }
        E.periodo = de || ate ? { de: de || '', ate: ate || '' } : null; E.menu = null; E.erros = {}; E.folha = 1; E.limparRascunho = true; desenhar(); break;
      }
      case 'folha': E.folha = Number(v); E.zerarLista = true; desenhar(); break;
      case 'tk-alterar': E.editTk = true; E.erros = {}; desenhar(); { const el = document.getElementById('t-principal'); if (el) { el.focus(); el.select(); } } break;
      case 'tk-cancelar': E.editTk = false; E.erros = {}; E.limparRascunho = true; desenhar(); break;
      case 'abrir': abrirCard(id); break;
      case 'acionar-dem': if (!d) break; if (!podeEditar(d)) { precisaEditar(d); break; } pedirAcionamento(d); break;
      case 'pendente-dem': if (!d) break; if (!podeEditar(d)) { precisaEditar(d); break; } pedirVoltaPendente(d); break;
      case 'tk-del': if (!d || !d.ticketPrincipal) break; {
        const n = d.ticketPrincipal; const acionada = d.situacao === 'acionada';
        E.modal = 'confirmar'; E.erros = {};
        E.modalDados = { titulo: 'Remover Ticket Principal?', texto: 'O ticket principal ' + n + ' será removido desta demanda.' + (acionada ? ' Sem ele não há acionamento: a demanda volta para Pendente (subtickets e datas continuam).' : '') + ' A remoção fica registrada no histórico.', botao: 'Remover', perigo: true,
          acao: () => acao(async () => { trocarDemanda((await api('DELETE', 'mudancas/' + d.id + '/ticket')).demanda); E.editTk = false; E.manterRolagem = true; aviso(acionada ? 'Ticket principal removido; a demanda voltou para Pendente.' : 'Ticket principal removido.'); destacar(d.id); desenhar(); }) };
        desenhar(); } break;
      case 'fechar-det': guardar(() => { E.aberta = null; E.erros = {}; desenhar(); }); break;
      case 'aba': if (v === E.aba) break; guardar(() => { E.aba = v; E.erros = {}; E.editTk = false; desenhar(); }); break;
      case 'excluir': { const x = demanda(id) || d; if (!x || x.situacao === 'concluida') break; E.menu = null; // Concluída não vai para a lixeira
        E.modal = 'confirmar'; E.erros = {};
        E.modalDados = { titulo: 'Excluir a Demanda ' + (x.sei || num4(x.id)) + '?', texto: 'Ela vai para a Lixeira e pode ser restaurada em até ' + DIAS_LIXEIRA + ' dias. Depois disso, é removida sem retorno.', motivo: true, botao: 'Excluir demanda', perigo: true,
          acao: (motivo) => acao(async () => {
            await api('DELETE', 'mudancas/' + x.id, { motivo });
            E.demandas = E.demandas.filter((y) => y.id !== x.id); E.aberta = null; E.sujo = false;
            await carregarCoordenador(); aviso('Demanda enviada para a Lixeira.'); desenhar();
          }) };
        desenhar(); document.getElementById('mc-motivo').focus(); break; }
      case 'lixeira': E.menu = null; E.modal = 'lixeira'; E.modalDados = null; desenhar(); acao(async () => { await carregarCoordenador(); if (E.modal === 'lixeira') desenhar(); }); break;
      case 'config': E.menu = null; E.cfg = { v: cfgRascunho(), tocados: {} }; E.modal = 'config'; E.modalDados = null; E.erros = {}; desenhar(); break;
      case 'cfg-fechar': { const st = cfgEstado(); if (!st.mudancas.length && !st.invalidos.length) { cfgFechar(); break; }
        E.modal = 'confirmar'; E.modalDados = { titulo: 'Descartar Alterações?', texto: 'Você mudou os valores e ainda não salvou.', botao: 'Descartar', perigo: true, acao: cfgFechar }; desenhar(); break; }
      case 'restaurar': acao(async () => {
        trocarDemanda(await api('POST', 'lixeira/' + id + '/restaurar'));
        E.lixeira = E.lixeira.filter((x) => x.id !== id); aviso('Demanda restaurada.'); desenhar();
      }); break;
      case 'concluir-dem': { const x = demanda(id) || d; if (x) pedirConclusao(x); break; }
      case 'cancelar':
        if (!d) break; E.menu = null;
        E.modal = 'confirmar'; E.erros = {};
        E.modalDados = { titulo: 'Cancelar a Demanda ' + num4(d.id) + '?', texto: 'A ação não poderá ser desfeita.', motivo: true, botao: 'Cancelar demanda', perigo: true,
          acao: (motivo) => acao(() => mudarSituacao(d, { situacao: 'cancelada', motivo }, 'Demanda cancelada.')) };
        desenhar(); document.getElementById('mc-motivo').focus(); break;
      case 'confirmar': {
        const c = E.modalDados || {}; const motivo = c.motivo ? val('mc-motivo') : '';
        if (c.motivo && !motivo) { E.erros.motivo = 'Informe o motivo.'; desenhar(); document.getElementById('mc-motivo').focus(); break; }
        if (c.agenda) {
          // o acionamento leva o agendamento confirmado aqui: Data de Início obrigatória, conclusão e hora opcionais
          const ini = dataISO('mc-ini'); const fim = dataISO('mc-fim'); const hora = horaVal('mc-hora');
          E.erros = {};
          E.erros.agenda = !ini && ini !== null ? 'Informe a Data de Início.' : erroDatas(ini, fim);
          if (hora === null) E.erros.agendaHora = 'Hora inválida. Use hh:mm, de 00:00 a 23:59.';
          if (!E.erros.agenda) delete E.erros.agenda;
          if (Object.keys(E.erros).length) { c.agenda = { ini: ini || '', fim: fim || '', hora: hora === null ? val('mc-hora') : hora }; desenhar(); break; }
          const fn = c.acao; E.modal = null; E.modalDados = null; fn({ inicio: ini, fim, hora }); break;
        }
        const fn = c.acao; E.modal = c.voltarPara || null; E.modalDados = c.voltarPara ? {} : null; E.erros = {}; if (fn) fn(motivo); else desenhar(); break;
      }
      case 'fechar-modal': {
        if (E.modal === 'confirmar' && E.cfg) { E.modal = 'config'; E.modalDados = null; E.erros = {}; desenhar(); break; } // Não/Voltar: segue editando os valores
        const volta = E.modal === 'confirmar' && E.modalDados && E.modalDados.voltarPara;
        if (E.modal === 'equipe') E.toast = null;
        E.modal = volta || null; E.modalDados = volta ? {} : null; E.erros = {}; desenhar(); break;
      }
      case 'copiar': copiar(v, 'Copiado: ' + v); break;
      // a confirmação fica no próprio botão (a senha não aparece em aviso nenhum)
      case 'copiar-senha': copiarTexto(v).then(() => { alvo.innerHTML = I.check; alvo.title = 'Senha copiada'; alvo.setAttribute('aria-label', 'Senha copiada'); alvo.classList.add('copiado'); },
        () => { alvo.title = 'Não foi possível copiar: selecione a senha e use Ctrl+C'; }); break;
      case 'relatorio': if (!d) break; E.menu = null; acao(async () => {
        const custo = await api('GET', 'mudancas/' + d.id + '/custo');
        abrirJanela(d.id, custo); desenhar();
      }); break;
      case 'fechar-janela': fecharJanela(); break;
      case 'baixar-relatorio': acao(baixarRelatorio); break;
      case 'acionamento': if (!d) break; E.menu = null; E.modal = 'acionamento'; E.modalDados = { id: d.id }; E.limparRascunho = true; desenhar(); break;
      case 'copiar-acionamento': { const t = document.getElementById('ac-texto'); const x = demanda(E.modalDados && E.modalDados.id); if (!t) break; copiar(t.value, 'Texto copiado. É só colar no SEI.');
        if (x) acao(async () => { trocarDemanda((await api('POST', 'mudancas/' + x.id + '/documento', { tipo: 'acionamento' })).demanda); }); break; }
      case 'copiar-tickets': if (d) { const t = textoTickets(d); if (t) copiar(t, 'Tickets copiados em texto.'); else { aviso('Esta demanda ainda não tem tickets.', true); desenhar(); } } break;
      case 'salvar-subs': if (d && temSubRasc()) acao(() => salvarSubtickets(d)); break;
      case 'inc-sub': { const x = demanda(E.aberta); if (!x) break; E.incSub = !(E.incSub ?? !x.subtickets.length); E.erros = {}; E.manterRolagem = true; desenhar(); if (E.incSub) focar('n-emp'); break; }
      case 'sub-desc': { if (!d) break; const s = d.subtickets[Number(alvo.dataset.i)]; if (!s) break;
        // recolher só esconde: o que foi digitado e não salvo continua no rascunho (E.subRasc)
        if (E.subDesc[s.numero]) {
          const ta = document.getElementById('sd-' + alvo.dataset.i); if (ta) ta.dispatchEvent(new Event('change', { bubbles: true }));
          delete E.subDesc[s.numero]; E.manterRolagem = true; desenhar(); break;
        }
        E.subDesc[s.numero] = true; E.manterRolagem = true; desenhar(); if (podeEditar(d)) focar('sd-' + alvo.dataset.i); break; }
      case 'sub-del': if (!d) break; { const s = d.subtickets[Number(alvo.dataset.i)]; if (!s) break;
        E.modal = 'confirmar'; E.erros = {};
        E.modalDados = { titulo: 'Remover Subticket?', texto: 'O subticket ' + s.empresa + ' ' + s.numero + ' será removido desta demanda. A remoção fica registrada no histórico.', botao: 'Remover', perigo: true,
          acao: () => acao(async () => { delete E.subRasc[s.numero]; delete E.subDesc[s.numero]; trocarDemanda((await api('DELETE', 'mudancas/' + d.id + '/subtickets/' + s.numero)).demanda); E.manterRolagem = true; aviso('Subticket removido.'); desenhar(); }) };
        desenhar(); } break;
      case 'sem-sei': { const el = document.getElementById('n-sei'); if (el) { el.disabled = alvo.checked; if (alvo.checked) { el.value = ''; } } } break;
    }
  });

  // o menu de um filtro nunca sai da janela: em tela estreita, fica a 12 px da borda
  function ajustaMenus() {
    const borda = 12;
    document.querySelectorAll('.filtro .dropdown-menu.show').forEach((m) => {
      m.style.transform = ''; m.style.width = '';
      if (m.offsetWidth > window.innerWidth - 2 * borda) m.style.width = (window.innerWidth - 2 * borda) + 'px';
      const r = m.getBoundingClientRect();
      const dx = r.left < borda ? borda - r.left : r.right > window.innerWidth - borda ? window.innerWidth - borda - r.right : 0;
      if (dx) m.style.transform = 'translateX(' + Math.round(dx) + 'px)';
    });
  }
  window.addEventListener('resize', () => { mostrarAbaAtiva(true); ajustaMenus(); });
  // as fontes chegam depois do primeiro desenho e mudam a largura das abas
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => mostrarAbaAtiva(true));
  // abas de situação: setas, Home e End trocam de aba (padrão de tablist)
  document.addEventListener('keydown', (ev) => {
    const tab = ev.target.closest && ev.target.closest('.sit-abas .sit-aba');
    if (!tab || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(ev.key)) return;
    const ls = [...document.querySelectorAll('.sit-abas .sit-aba')]; const i = ls.indexOf(tab);
    const j = ev.key === 'Home' ? 0 : ev.key === 'End' ? ls.length - 1 : (i + (ev.key === 'ArrowRight' ? 1 : -1) + ls.length) % ls.length;
    ev.preventDefault(); ev.stopImmediatePropagation(); ls[j].click();
    const nova = document.querySelector('.sit-abas .sit-aba[aria-selected="true"]'); if (nova) nova.focus();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && CAL) { const id = CAL.id; fecharCal(); const i = document.getElementById(id); if (i) i.focus(); return; }
    // Esc recolhe menus e calendário; os modais fecham só pelo X
    if (ev.key === 'Escape') { if (E.menu) { E.menu = null; desenhar(); } return; }
    if (ev.key === 'Enter' && ev.target.id === 'f-local-q') { ev.preventDefault(); const b = document.querySelector('.pop-local .op-local:not([hidden])'); if (b) b.click(); return; }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && (ev.target.classList.contains('linha-dem') || ev.target.classList.contains('postit'))) {
      ev.preventDefault(); abrirCard(Number(ev.target.dataset.id));
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('tk-card')) { ev.preventDefault(); ev.target.click(); }
  });

  let tBusca;
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.id === 'f-local-q') { E.localQ = t.value; filtrarLocais(); return; }
    if (t.dataset.campo === 'busca') { E.busca = t.value; E.folha = 1; clearTimeout(tBusca); tBusca = setTimeout(desenhar, 120); return; }
    if (t.dataset.combo !== undefined) { comboAbrir(t); if (t.closest('#form-dados')) marcarSujo(); return; }
    if (t.dataset.mask === 'hora') {
      if (t.closest('#form-dados')) marcarSujo();
      const g = t.value.replace(/\D/g, '').slice(0, 4);
      const f = g.length > 2 ? g.slice(0, 2) + ':' + g.slice(2) : g;
      if (f !== t.value) { t.value = f; t.setSelectionRange(f.length, f.length); }
      return;
    }
    if (t.dataset.mask === 'data') {
      if (t.closest('#form-dados')) marcarSujo();
      const g = t.value.replace(/\D/g, '').slice(0, 8);
      const f = g.length > 4 ? g.slice(0, 2) + '/' + g.slice(2, 4) + '/' + g.slice(4) : g.length > 2 ? g.slice(0, 2) + '/' + g.slice(2) : g;
      if (f !== t.value) { t.value = f; t.setSelectionRange(f.length, f.length); }
      if (CAL && CAL.id === t.id) { const iso = textoISO(f); if (iso) { CAL.ano = +iso.slice(0, 4); CAL.mes = +iso.slice(5, 7) - 1; } desenharCal(); }
      return;
    }
    if (t.dataset.mask === 'ticket' || t.dataset.mask === 'tickets') {
      const f = t.dataset.mask === 'ticket' ? t.value.replace(/\D/g, '').slice(0, 7) : t.value.replace(/[^\d /,;]/g, '').replace(/\d{8,}/g, (g) => g.slice(0, 7));
      if (f !== t.value) { const pos = Math.min(t.selectionStart, f.length); t.value = f; t.setSelectionRange(pos, pos); }
      return;
    }
    if (t.dataset.mask === 'sei') {
      if (t.closest('#form-dados')) marcarSujo();
      const f = fmtSei(t.value); if (f !== t.value) { t.value = f; t.setSelectionRange(f.length, f.length); }
      return;
    }
    if (t.closest && t.closest('#form-dados')) marcarSujo();
    if (t.dataset.cont) { const c = document.getElementById(t.id + '-cont'); if (c) c.textContent = t.value.length + '/' + t.dataset.cont; }
    // descrição do subticket: entra no rascunho a cada letra; só redesenha quando o botão Salvar alterações aparece ou some
    if (t.dataset.campoSub === 'descricao') {
      const d = demanda(E.aberta); const sub = d && d.subtickets[Number(t.dataset.i)]; if (!sub || !podeEditar(d)) return;
      const antes = temSubRasc(); const r = Object.assign({}, E.subRasc[sub.numero]);
      if (t.value.trim() === (sub.descricao || '')) delete r.descricao; else r.descricao = t.value.trim();
      if (Object.keys(r).length) E.subRasc[sub.numero] = r; else delete E.subRasc[sub.numero];
      if (antes !== temSubRasc()) { E.manterRolagem = true; desenhar(); }
      else { const tr = t.closest('tr'); if (tr) tr.classList.toggle('sub-alterado', 'descricao' in r); }
      return;
    }
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.campo && t.dataset.campo !== 'busca') { E[t.dataset.campo] = t.value; E.folha = 1; desenhar(); return; }
    if (t.id === 'tr-dest' && E.erros.transf) { E.erros.transf = ''; const er = document.querySelector('.equipe .erro'); if (er) er.remove(); t.removeAttribute('aria-invalid'); }
    if (t.name === 'tr-d') { const all = [...document.querySelectorAll('input[name="tr-d"]')]; const l = document.querySelector('[data-acao=tr-todas]'); if (l) l.textContent = all.every((c) => c.checked) ? 'Desmarcar todas' : 'Marcar todas'; atualizaTransf(); return; }
    if (t.id === 'rl-infra' || t.id === 'rl-wecom') { atualizaSomas(); return; }
    if (t.id === 'n-emp') {
      E.ultimaEmp = t.value; trocarFinalidade(); ajustarMetro();
      // escolhida a empresa, abre a descrição opcional para já preencher na inclusão
      const cd = document.querySelector('.campo-sdesc'); if (cd) cd.hidden = !t.value;
      return;
    }
    if (t.id === 'n-fin') { ajustarMetro(); return; }
    if (t.dataset.campoSub && !podeEditar(demanda(E.aberta))) { precisaEditar(demanda(E.aberta)); return; }
    if (t.closest && t.closest('#form-dados')) marcarSujo();
    if (t.dataset.campoSub) {
      const d = demanda(E.aberta); if (!d) return; const sub = d.subtickets[Number(t.dataset.i)]; if (!sub) return;
      if (!E.subRasc) E.subRasc = {};
      const campo = t.dataset.campoSub === 'finalidade' ? 'servico' : t.dataset.campoSub; const valor = t.value.trim();
      if (campo === 'metro' && valor && !(Number.isInteger(Number(valor)) && Number(valor) >= 1 && Number(valor) <= 9999)) { t.value = sub.metro || ''; aviso('Informe o metro linear em número inteiro (1 a 9999).', true); desenhar(); return; }
      if (campo === 'quantidade' && !(parseInt(valor, 10) >= 1 && parseInt(valor, 10) <= 999)) { t.value = sub.quantidade || ''; return; }
      if (campo === 'numero' && !/^\d{7}$/.test(valor)) { t.value = (E.subRasc[sub.numero] || {}).numero || sub.numero; aviso('O número do subticket tem 7 dígitos.', true); desenhar(); return; }
      const salvo = { numero: sub.numero, servico: sub.finalidade || '', quantidade: String(sub.quantidade), metro: sub.metro ? String(sub.metro) : '', descricao: sub.descricao || '' }[campo];
      const r = Object.assign({}, E.subRasc[sub.numero]);
      if (valor === salvo) delete r[campo]; else r[campo] = valor;
      // voltar ao serviço salvo devolve também o metro salvo
      if (campo === 'servico' && valor === salvo) delete r.metro;
      if (Object.keys(r).length) E.subRasc[sub.numero] = r; else delete E.subRasc[sub.numero];
      E.manterRolagem = true; desenhar();
      return;
    }
  });

  // ao trocar a empresa, o select de serviço mostra só os serviços dela
  function trocarFinalidade() {
    const emp = document.getElementById('n-emp'); const fin = document.getElementById('n-fin'); if (!emp || !fin) return;
    if (fin.dataset.emp === emp.value) return;
    const atual = fin.value; fin.innerHTML = opcoesServ(emp.value, atual); fin.dataset.emp = emp.value;
  }
  // o campo Metro Linear só aparece para WECOM em Instalação ou Infraestrutura
  function ajustarMetro() {
    const m = document.getElementById('n-metro'); if (!m) return;
    const ativo = usaMetro(val('n-emp'), val('n-fin')); m.disabled = !ativo; if (!ativo) m.value = '';
    m.closest('.add-sub').classList.toggle('com-metro', ativo);
  }
  // Configuração de valores: guarda o rascunho, formata ao sair do campo e seleciona ao entrar
  document.addEventListener('input', (ev) => { const t = ev.target; if (t.dataset && t.dataset.cfg && E.cfg) { E.cfg.v[t.id] = t.value; atualizaConfig(); } });
  document.addEventListener('change', (ev) => {
    const t = ev.target; if (!(t.dataset && t.dataset.cfg && E.cfg)) return;
    E.cfg.tocados[t.id] = true; const x = lerValor(t.value);
    if (x !== null) { t.value = valorCampo(x); E.cfg.v[t.id] = t.value; }
    atualizaConfig();
  });
  document.addEventListener('focusin', (ev) => { if (ev.target.dataset && ev.target.dataset.cfg) ev.target.select(); });
  // botão de transferir mostra quantas demandas vão
  // a descrição do post-it mostra só as linhas inteiras que cabem, com reticências na última
  function ajustaPostits() {
    document.querySelectorAll('.pi-desc').forEach((p) => {
      p.style.webkitLineClamp = 'unset'; p.style.maxHeight = ''; p.style.flex = '';
      const lh = parseFloat(getComputedStyle(p).lineHeight) || 19; const n = Math.max(1, Math.floor((p.clientHeight + 1) / lh));
      p.style.webkitLineClamp = String(n); p.style.maxHeight = (n * lh) + 'px'; p.style.flex = '0 1 auto';
    });
  }
  // ao rolar, o calendário acompanha o campo; se o campo sair da tela, fecha
  window.addEventListener('scroll', () => {
    if (!CAL) return; const i = document.getElementById(CAL.id); if (!i) { fecharCal(); return; }
    const r = i.getBoundingClientRect(); if (r.bottom < 0 || r.top > window.innerHeight) fecharCal(); else desenharCal();
  }, true);
  let tAjuste; window.addEventListener('resize', () => { if (CAL) fecharCal(); clearTimeout(tAjuste); tAjuste = setTimeout(ajustaPostits, 80); });
  function atualizaTransf() {
    const b = document.getElementById('tr-ok'); if (!b || !E.modalDados || !E.modalDados.transf) return;
    const n = document.querySelectorAll('input[name="tr-d"]:checked').length; const des = E.modalDados.transf.desativar;
    b.textContent = n ? 'Transferir ' + n + (n === 1 ? ' demanda' : ' demandas') + (des ? ' e excluir' : '') : (des ? 'Excluir sem transferir' : 'Transferir');
  }
  // lista de locais
  let CB = { inp: null, itens: [], ativo: -1 };
  function marcarTrecho(txt, q) {
    if (!q) return esc(txt);
    const i = normal(txt).indexOf(q); if (i < 0) return esc(txt);
    return esc(txt.slice(0, i)) + '<mark>' + esc(txt.slice(i, i + q.length)) + '</mark>' + esc(txt.slice(i + q.length));
  }
  function comboAbrir(inp, tudo) {
    const lista = document.getElementById(inp.id + '-lista'); if (!lista) return;
    const q = tudo ? '' : normal(inp.value.trim());
    let html = ''; const itens = [];
    // a lista mostra só o nome do local (Agudo, Alegrete…), mais fácil de localizar
    const todos = CAT.nomes;
    (q ? todos.filter((l) => normal(l).includes(q)) : todos).forEach((l) => { const i = itens.length; itens.push(l); html += `<li class="combo-op ${l === inp.value ? 'escolhido' : ''}" role="option" id="${inp.id}-op-${i}" data-i="${i}">${marcarTrecho(l, q)}</li>`; });
    if (!itens.length) html = `<li class="combo-vazio">Nenhum local encontrado.</li>`;
    lista.innerHTML = html; lista.hidden = false; inp.setAttribute('aria-expanded', 'true');
    CB = { inp, itens, ativo: q && itens.length ? 0 : itens.indexOf(inp.value) };
    comboAtivo();
  }
  function comboAtivo() {
    if (!CB.inp) return;
    const lista = document.getElementById(CB.inp.id + '-lista'); if (!lista) return;
    lista.querySelectorAll('.combo-op').forEach((li) => li.classList.toggle('ativo', Number(li.dataset.i) === CB.ativo));
    const at = document.getElementById(CB.inp.id + '-op-' + CB.ativo);
    if (at) { CB.inp.setAttribute('aria-activedescendant', at.id); at.scrollIntoView({ block: 'nearest' }); } else CB.inp.removeAttribute('aria-activedescendant');
  }
  function comboFechar() {
    if (!CB.inp) return;
    const lista = document.getElementById(CB.inp.id + '-lista'); if (lista) lista.hidden = true;
    CB.inp.setAttribute('aria-expanded', 'false'); CB.inp.removeAttribute('aria-activedescendant');
    CB = { inp: null, itens: [], ativo: -1 };
  }
  function comboEscolher(i) {
    const inp = CB.inp; if (!inp || CB.itens[i] == null) return;
    inp.value = CB.itens[i]; inp.removeAttribute('aria-invalid');
    if (inp.closest('#form-dados')) marcarSujo();
    comboFechar();
  }
  document.addEventListener('focusin', (ev) => { const t = ev.target; if (t.dataset && t.dataset.combo !== undefined) comboAbrir(t, CAT.nomes.includes(t.value)); });
  document.addEventListener('focusout', (ev) => { if (ev.target.dataset && ev.target.dataset.combo !== undefined) setTimeout(() => { if (CB.inp === ev.target && document.activeElement !== ev.target) comboFechar(); }, 100); });
  // mantém o foco no campo ao clicar na lista: sem isso, apertar a barra de rolagem fechava a lista
  document.addEventListener('mousedown', (ev) => {
    if (!ev.target.closest('.combo-lista')) return; ev.preventDefault();
    const op = ev.target.closest('.combo-op'); if (op) comboEscolher(Number(op.dataset.i));
  });
  document.addEventListener('keydown', (ev) => {
    const t = ev.target; if (!t.dataset || t.dataset.combo === undefined) return;
    const aberta = CB.inp === t;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault(); if (!aberta) { comboAbrir(t, true); return; }
      const n = CB.itens.length; if (!n) return;
      CB.ativo = ev.key === 'ArrowDown' ? (CB.ativo + 1) % n : (CB.ativo <= 0 ? n - 1 : CB.ativo - 1); comboAtivo();
    } else if (ev.key === 'Enter' && aberta && CB.ativo >= 0) { ev.preventDefault(); comboEscolher(CB.ativo); }
    else if (ev.key === 'Escape' && aberta) { ev.preventDefault(); ev.stopImmediatePropagation(); comboFechar(); }
    else if (ev.key === 'Tab' && aberta && CB.ativo >= 0 && normal(t.value).length) { comboEscolher(CB.ativo); }
  }, true);


  // a cada 5 minutos, com a tela parada (sem card nem janela aberta), relê a lista, porque a data muda e outras
  // pessoas alteram demandas. A tela não tem contador: a sessão acaba em Sair, ao fechar o navegador ou depois de 8 horas sem uso (servidor)
  setInterval(() => {
    if (!E.carregado || E.aberta || E.modal || E.ocupado || document.hidden) return;
    recarregar().then(desenhar, () => { /* sem conexão: tenta de novo na próxima vez */ });
  }, 5 * 60000);

  // caixas de texto crescem até mostrar todo o conteúdo (descrição até 250 caracteres sem rolagem)
  // card arrastável pelo cabeçalho: guarda o deslocamento (E.detDesl) e o reaplica a cada redesenho
  function moverDetalhe() {
    const m = document.querySelector('.modal-content.det'); if (!m || !E.detDesl) return;
    m.style.transform = 'translate(' + E.detDesl.x + 'px, ' + E.detDesl.y + 'px)';
  }
  let ARRASTO_DET = null;
  // só do nome da comarca para cima (a linha de baixo, com SEI, ticket e datas, fica livre para copiar e clicar)
  function areaArrasto(cab, ev) {
    if (ev.target.closest('button, a, input, textarea, select, label')) return false;
    const l1 = cab.querySelector('.det-l1'); return !!l1 && ev.clientY <= l1.getBoundingClientRect().bottom;
  }
  document.addEventListener('pointermove', (ev) => {
    if (ARRASTO_DET) return;
    const cab = ev.target.closest && ev.target.closest('.det > .det-cab'); if (cab) cab.classList.toggle('pode-arrastar', areaArrasto(cab, ev));
  });
  document.addEventListener('pointerdown', (ev) => {
    const cab = ev.target.closest && ev.target.closest('.det > .det-cab'); if (!cab || ev.button !== 0 || !areaArrasto(cab, ev)) return;
    const m = cab.closest('.det'); const d0 = E.detDesl || { x: 0, y: 0 }; const r = m.getBoundingClientRect();
    ARRASTO_DET = { m, cab, x0: ev.clientX - d0.x, y0: ev.clientY - d0.y, base: { left: r.left - d0.x, top: r.top - d0.y, w: r.width } };
    cab.setPointerCapture(ev.pointerId); m.classList.add('arrastando'); ev.preventDefault();
  });
  document.addEventListener('pointermove', (ev) => {
    const a = ARRASTO_DET; if (!a) return;
    // o cabeçalho nunca sai da tela
    const x = Math.min(Math.max(ev.clientX - a.x0, -a.base.left - a.base.w + 120), window.innerWidth - a.base.left - 120);
    const y = Math.min(Math.max(ev.clientY - a.y0, -a.base.top), window.innerHeight - a.base.top - 64);
    E.detDesl = { x: Math.round(x), y: Math.round(y) }; moverDetalhe();
  });
  const soltarDet = () => { if (ARRASTO_DET) { ARRASTO_DET.m.classList.remove('arrastando'); ARRASTO_DET = null; } };
  document.addEventListener('pointerup', soltarDet); document.addEventListener('pointercancel', soltarDet);

  function alturaDetalhe() {
    const m = document.querySelector('.modal-content.det'); if (!m) return;
    // altura exata, com fração: offsetHeight arredonda e o cabeçalho, centralizado, pulava ao trocar de aba
    if (E.aba === 'dados') { m.style.height = ''; E.detAlt = m.getBoundingClientRect().height; E.detAltDe = E.aberta; return; }
    // entrou direto em Tickets ou Histórico: mede a aba Detalhes antes de exibir, para o modal não mudar de tamanho depois
    if (E.detAltDe !== E.aberta) {
      const corpo = m.querySelector('.det-corpo'); const filhos = [...corpo.childNodes];
      corpo.innerHTML = abaDados(demanda(E.aberta)); ajustaTextos(); m.style.height = '';
      E.detAlt = m.getBoundingClientRect().height; E.detAltDe = E.aberta;
      corpo.replaceChildren(...filhos);
    }
    m.style.height = E.detAlt + 'px';
  }
  function ajustaTextos() {
    document.querySelectorAll('textarea.txt').forEach((t) => { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; });
  }
  document.addEventListener('input', (ev) => { if (ev.target.matches && ev.target.matches('textarea.txt')) { ev.target.style.height = 'auto'; ev.target.style.height = (ev.target.scrollHeight + 2) + 'px'; } });

  desenhar();
  // com sessão, carrega tudo; sem ela, abre a consulta (o botão Entrar fica no topo)
  api('GET', 'sessao').then((s) => iniciarSessao(s), (e) => {
    if (e.status !== 401) { aviso(e.message, true); desenhar(); return; }
    carregarTudo().then(desenhar, (x) => { aviso(x.message, true); desenhar(); });
  });
})();
