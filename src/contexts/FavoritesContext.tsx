import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';

interface FavoritesContextType {
  favorites: string[];
  isFavorite: (key: string) => boolean;
  toggleFavorite: (key: string) => void;
  addFavorite: (key: string) => void;
  removeFavorite: (key: string) => void;
}

const FavoritesContext = createContext<FavoritesContextType | undefined>(undefined);

const STORAGE_KEY = 'era-da-mana-favorites';

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return [];
      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed)) return [];
      // Chaves antigas (só o id, sem '/') são descartadas: ids podem se
      // repetir entre categorias e não há como saber a categoria original.
      return parsed.filter((f): f is string => typeof f === 'string' && f.includes('/'));
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
    } catch {
      // Storage full or unavailable
    }
  }, [favorites]);

  // As chaves são `${category}/${id}` (ex.: "magias/bleed"), pois o mesmo
  // id pode existir em categorias diferentes.
  const isFavorite = (key: string) => favorites.includes(key);

  const toggleFavorite = (key: string) => {
    setFavorites(prev =>
      prev.includes(key) ? prev.filter(f => f !== key) : [...prev, key]
    );
  };

  const addFavorite = (key: string) => {
    setFavorites(prev => prev.includes(key) ? prev : [...prev, key]);
  };

  const removeFavorite = (key: string) => {
    setFavorites(prev => prev.filter(f => f !== key));
  };

  return (
    <FavoritesContext.Provider value={{ favorites, isFavorite, toggleFavorite, addFavorite, removeFavorite }}>
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error('useFavorites must be used within FavoritesProvider');
  }
  return context;
}
