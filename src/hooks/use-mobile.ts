import * as React from "react"

// Layout empilhado do editor: celular/tablet em pé (<900px) e celular
// deitado (altura baixa) — o layout desktop de 3 painéis esmaga nessas
// proporções. Desktop de verdade (>=900px e altura normal) mantém painéis.
const QUERY = "(max-width: 899px), (max-height: 500px) and (max-width: 1024px)"

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined)

  React.useEffect(() => {
    const mql = window.matchMedia(QUERY)
    const onChange = () => setIsMobile(mql.matches)
    mql.addEventListener("change", onChange)
    setIsMobile(mql.matches)
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return !!isMobile
}
