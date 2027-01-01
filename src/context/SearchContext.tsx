import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

const SESSION_QUERY_KEY = 'kmb_search_query'

interface SearchContextValue {
  isOpen: boolean
  searchQuery: string
  setSearchQuery: (query: string) => void
  appendChar: (character: string) => void
  backspace: () => void
  clearSearch: () => void
  openSearch: () => void
  closeSearch: () => void
  selectRouteAndClose: () => void
}

const SearchContext = createContext<SearchContextValue | null>(null)

function readInitialQuery(): string {
  try {
    return sessionStorage.getItem(SESSION_QUERY_KEY) ?? ''
  } catch {
    return ''
  }
}

export function SearchProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchQuery, setSearchQueryState] = useState(readInitialQuery)

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_QUERY_KEY, searchQuery)
    } catch {
      // Session storage may be unavailable in private browsing.
    }
  }, [searchQuery])

  useEffect(() => {
    if (!isOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [isOpen])

  const setSearchQuery = useCallback((query: string) => {
    setSearchQueryState(query.toUpperCase())
  }, [])

  const appendChar = useCallback((character: string) => {
    setSearchQueryState((previous) => {
      if (previous.length >= 6) return previous
      return (previous + character).toUpperCase()
    })
  }, [])

  const backspace = useCallback(() => {
    setSearchQueryState((previous) => previous.slice(0, -1))
  }, [])

  const clearSearch = useCallback(() => {
    setSearchQueryState('')
  }, [])

  const openSearch = useCallback(() => {
    setIsOpen(true)
  }, [])

  const closeSearch = useCallback(() => {
    setIsOpen(false)
  }, [])

  const selectRouteAndClose = useCallback(() => {
    setIsOpen(false)
  }, [])

  return (
    <SearchContext.Provider
      value={{
        isOpen,
        searchQuery,
        setSearchQuery,
        appendChar,
        backspace,
        clearSearch,
        openSearch,
        closeSearch,
        selectRouteAndClose,
      }}
    >
      {children}
    </SearchContext.Provider>
  )
}

export function useSearch(): SearchContextValue {
  const context = useContext(SearchContext)
  if (!context) {
    throw new Error('useSearch must be used within a SearchProvider')
  }
  return context
}
