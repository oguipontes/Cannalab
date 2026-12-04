// Descobrir: obras e autores sobre um tema livre (começa pelo tema do seu projeto).
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Botao, Campo, Modal } from '../../componentes/ui'
import { useConfiguracoes } from '../../lib/configuracoes'
import { Relacionados } from './Relacionados'

export function Descobrir({ aberto, aoFechar }: { aberto: boolean; aoFechar: () => void }) {
  const { config } = useConfiguracoes()
  const tema = config?.projeto_tema ?? ''
  const [texto, setTexto] = useState('')
  const [busca, setBusca] = useState('')
  useEffect(() => {
    if (aberto) { setTexto(tema); setBusca(tema) }
  }, [aberto, tema])

  return (
    <Modal aberto={aberto} aoFechar={aoFechar} titulo="Descobrir trabalhos e autores" largura={720}>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setBusca(texto.trim()) }}>
        <Campo autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Um tema, ex.: iluminação LED no cultivo indoor de cannabis" />
        <Botao type="submit" variante="primario" icone={<Search size={15} />} disabled={texto.trim().length < 3}>Buscar</Botao>
      </form>
      {!tema && !busca && <p className="mt-3 text-[0.82rem] text-fraco">Dica: cadastre o tema do seu projeto na página Projeto e ele aparece aqui sozinho.</p>}
      {busca.length >= 3 && <div className="mt-4"><Relacionados key={busca} texto={busca} /></div>}
    </Modal>
  )
}
