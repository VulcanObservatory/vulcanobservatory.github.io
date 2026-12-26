const ARCHIVE = 'https://vulcao.org/'
const ARCHIVE_PDFS = new Set([
  'jornal/jornal-vulcao-monthly-2026-11-30.pdf',
  'jornal/cidades/aguas-da-prata/jornal-vulcao-aguas-da-prata-monthly-2026-11-30.pdf',
  'jornal/cidades/pocos-de-caldas/jornal-vulcao-pocos-de-caldas-monthly-2026-11-30.pdf',
])
const fileName = /^[a-z0-9][a-z0-9._-]*\.(pdf|html|json|csv)$/i
const slugName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function journalEditionLinks(base, issue, city) {
  const dir = city ? `jornal/cidades/${city}/` : 'jornal/'
  const path = (name) => typeof name === 'string' && fileName.test(name) && (!city || slugName.test(city)) ? dir + name : null
  const pdfPath = path(issue.file)
  const externalPdf = !!pdfPath && ARCHIVE_PDFS.has(pdfPath)
  const local = (name) => { const p = path(name); return p ? base + p : null }
  const csvPath = path(issue.data_csv)
  return {
    pdf: externalPdf ? ARCHIVE + pdfPath : local(issue.file),
    html: local(issue.html),
    json: externalPdf ? null : local(issue.data_json),
    csv: externalPdf ? (csvPath === pdfPath.slice(0, -4) + '.csv' ? ARCHIVE + csvPath : null) : local(issue.data_csv),
    externalPdf,
  }
}
