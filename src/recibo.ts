import { moeda, quantidade } from './regras'
import { FORMAS, type Base } from './tipos'

const LARGURA = 80, MARGEM = 6, DIREITA = LARGURA - MARGEM, UTIL = LARGURA - 2 * MARGEM
const PROPORCAO_LOGO = 259 / 1000

/** A fonte do PDF só tem as letras do alfabeto latino: tira emojis e afins, que sairiam trocados. */
const limpar = (t: string) => t.normalize('NFC').replace(/\s+/g, ' ').replace(/[^\x20-\x7e\xa1-\xff]/g, '').replace(/ +/g, ' ').trim()

/** Recibo de 80 mm, em uma página só, com a altura que os itens pedirem. */
export async function gerarRecibo(d: Base, venda_id: string, logo: string | HTMLImageElement): Promise<File> {
  const { jsPDF } = await import('jspdf')
  const v = d.vendas.find((x) => x.id === venda_id)!
  const cliente = d.clientes.find((c) => c.id === v.cliente_id)
  const quando = new Date(v.criado_em)

  const desenhar = (altura: number) => {
    const pdf = new jsPDF({ unit: 'mm', format: [LARGURA, altura], orientation: altura < LARGURA ? 'landscape' : 'portrait' })
    let y = 7
    const estilo = (corpo: number, forte = false, cor = '#171b1f') => pdf.setFont('helvetica', forte ? 'bold' : 'normal').setFontSize(corpo).setTextColor(cor)
    /** Escreve à esquerda, quebrando a linha, e o valor à direita na primeira delas. */
    const linha = (esquerda: string, direita = '', passo = 4.6) => {
      const valor = limpar(direita)
      const largura = UTIL - (valor ? pdf.getTextWidth(valor) + 3 : 0)
      if (valor) pdf.text(valor, DIREITA, y, { align: 'right' })
      for (const parte of pdf.splitTextToSize(limpar(esquerda), largura) as string[]) {
        pdf.text(parte, MARGEM, y)
        y += passo
      }
    }
    const divisa = () => {
      pdf.setDrawColor('#c9cfd4').setLineWidth(0.2).line(MARGEM, y - 2, DIREITA, y - 2)
      y += 3.6
    }

    const larguraLogo = 56
    pdf.addImage(logo, 'PNG', (LARGURA - larguraLogo) / 2, y, larguraLogo, larguraLogo * PROPORCAO_LOGO, 'logo', 'MEDIUM')
    y += larguraLogo * PROPORCAO_LOGO + 8

    estilo(12, true)
    linha('Recibo de venda', '', 5.4)
    estilo(9, false, '#545d66')
    linha(quando.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))
    if (cliente) linha(`Cliente: ${cliente.nome}`)
    if (v.cancelada_em) {
      estilo(10, true, '#a3320b')
      linha('VENDA CANCELADA')
    }
    y += 1
    divisa()

    for (const m of d.movimentos.filter((x) => x.venda_id === venda_id)) {
      const p = d.produtos.find((x) => x.id === m.produto_id)
      const total = m.valor_total ?? 0
      estilo(10, true)
      linha(p?.nome ?? 'Produto', moeda(total), 4.4)
      estilo(8.5, false, '#545d66')
      linha(`${quantidade(-m.quantidade, p?.unidade ?? '')} x ${moeda(total / -m.quantidade)}`)
      y += 1.2
    }
    y += 0.8
    divisa()

    y += 1
    estilo(14, true, '#9c1c22')
    linha('Total', moeda(v.total), 6.5)
    estilo(10)
    for (const l of d.lancamentos.filter((x) => x.venda_id === venda_id)) linha(FORMAS[l.forma], moeda(l.valor), 4.8)

    y += 5
    estilo(9)
    pdf.text('Obrigado pela preferência!', LARGURA / 2, y, { align: 'center' })
    y += 4.4
    estilo(8, false, '#545d66')
    pdf.text('Recibo sem valor fiscal', LARGURA / 2, y, { align: 'center' })
    return { pdf, fim: y + 7 }
  }

  // O primeiro desenho só mede a altura; o segundo é o recibo.
  const { pdf } = desenhar(desenhar(200).fim)
  pdf.setProperties({ title: 'Recibo Mercadinho Exemplo' })
  const nome = `recibo-mercadinho-${quando.toLocaleDateString('sv')}-${quando.toTimeString().slice(0, 5).replace(':', 'h')}.pdf`
  return new File([pdf.output('blob')], nome, { type: 'application/pdf' })
}

/** Abre o "Compartilhar" do celular com o PDF. Onde não existe, baixa o arquivo. */
export async function enviarRecibo(arquivo: File): Promise<'enviado' | 'cancelado' | 'baixado'> {
  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] })
      return 'enviado'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelado'
    }
  }
  const url = URL.createObjectURL(arquivo)
  Object.assign(document.createElement('a'), { href: url, download: arquivo.name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'baixado'
}
