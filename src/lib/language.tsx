import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

const translations = {
  "Let's play bingo!": "Laten we bingo spelen!",
  "A little party in every card.": "Een feestje op iedere kaart.",
  "Create a game": "Maak een spel",
  "Your games": "Jouw spellen",
  "No games yet. Let the fun begin!": "Nog geen spellen. Laat het feest beginnen!",
  "Game name": "Naam van het spel",
  "Game type": "Soort bingo",
  Numbers: "Getallen",
  "Your own words": "Eigen woorden",
  "YouTube playlist": "YouTube-afspeellijst",
  "YouTube player failed to load.": "De YouTube-speler kon niet worden geladen.",
  "Card size": "Kaartformaat",
  "Winning patterns": "Winnende patronen",
  "You can change winning patterns at any time.": "Je kunt de winnende patronen altijd aanpassen.",
  Row: "Rij",
  Column: "Kolom",
  Diagonal: "Diagonaal",
  "Full card": "Volle kaart",
  "Options, one per line": "Opties, één per regel",
  "Player names, one per line (optional)": "Spelersnamen, één per regel (optioneel)",
  "At least {count} unique options": "Minstens {count} unieke opties",
  "Playlist URL": "URL van afspeellijst",
  "Import playlist": "Afspeellijst importeren",
  "Make your YouTube playlist public and include enough available videos.":
    "Maak je YouTube-afspeellijst openbaar en voeg genoeg beschikbare video's toe.",
  "Creating…": "Bezig met maken…",
  "Create my bingo": "Maak mijn bingo",
  Home: "Home",
  Organizer: "Spelleider",
  Players: "Spelers",
  "Share player page": "Deel spelerspagina",
  "Copy link": "Kopieer link",
  "Copied!": "Gekopieerd!",
  "Your secret organizer link": "Jouw geheime spelleiderlink",
  "Keep this link safe. Anyone with it can control the game.":
    "Bewaar deze link goed. Iedereen met deze link kan het spel bedienen.",
  "Next draw": "Volgende trekking",
  "All options have been drawn!": "Alle opties zijn getrokken!",
  "Latest draw": "Laatste trekking",
  "Ready when you are!": "Klaar voor de start!",
  "Draw history": "Eerdere trekkingen",
  "No draws yet": "Nog niets getrokken",
  "Mark or unmark a draw": "Markeer of verwijder een trekking",
  "Online players": "Online spelers",
  "Potential bingo!": "Mogelijke bingo!",
  "No players online yet.": "Nog geen spelers online.",
  Card: "Kaart",
  "Choose your name": "Kies je naam",
  "Open your card": "Open je kaart",
  "Enter a card number": "Vul een kaartnummer in",
  "Open card": "Open kaart",
  "Tap the squares to mark your card.": "Tik op de vakjes om je kaart te markeren.",
  "Your marks stay on this device.": "Je markeringen blijven op dit apparaat.",
  "Loading…": "Laden…",
  "Something went wrong": "Er ging iets mis",
  "Try again": "Probeer opnieuw",
  "Game not found": "Spel niet gevonden",
  "Play the playlist here. Songs are drawn when playback starts; you can adjust draws below.":
    "Speel de afspeellijst hier af. Nummers worden getrokken als ze beginnen; je kunt de trekkingen hieronder aanpassen.",
  Feedback: "Feedback",
  "Send the flamingo a note": "Stuur de flamingo een berichtje",
  "Your message": "Jouw bericht",
  "Name (optional)": "Naam (optioneel)",
  "Email (optional)": "E-mail (optioneel)",
  Send: "Versturen",
  "Thanks! Your note is on its way.": "Bedankt! Je berichtje is onderweg.",
  "Support the flamingo": "Steun de flamingo",
  Language: "Taal",
  Settings: "Instellingen",
  Theme: "Thema",
  Light: "Licht",
  Dark: "Donker",
  System: "Systeem",
  "This game has no named players yet.": "Dit spel heeft nog geen spelersnamen.",
  "Choose at least one winning pattern.": "Kies minstens één winnend patroon.",
  "Please enter a valid YouTube playlist URL.": "Vul een geldige YouTube-afspeellijst-URL in.",
  "The organizer link is missing. Open your saved secret link.":
    "De spelleiderlink ontbreekt. Open je opgeslagen geheime link.",
  "Music bingo": "Muziekbingo",
  "Share this page so players can pick their name.":
    "Deel deze pagina zodat spelers hun naam kunnen kiezen.",
  "Your browser could not save this game. Bookmark your organizer link.":
    "Je browser kon dit spel niet opslaan. Bewaar je spelleiderlink als bladwijzer.",
  "Your browser could not save your marks.": "Je browser kon je markeringen niet opslaan.",
  "Your browser could not save the language preference.":
    "Je browser kon je taalkeuze niet opslaan.",
  "Your browser could not save the theme preference.": "Je browser kon je themakeuze niet opslaan.",
  "Could not copy the link. Copy it from the address bar.":
    "Kopiëren is mislukt. Kopieer de link uit de adresbalk.",
} as const;
export type Text = keyof typeof translations;
type Language = "en" | "nl";
type LanguageContext = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: Text, values?: Record<string, string | number>) => string;
};
const context = createContext<LanguageContext | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, updateLanguage] = useState<Language>("en");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("bingoflamingo.language");
      updateLanguage(
        saved === "nl" || saved === "en"
          ? saved
          : navigator.language.toLowerCase().startsWith("nl")
            ? "nl"
            : "en",
      );
    } catch {
      console.error("Language preference could not be read.");
    }
  }, []);
  function setLanguage(next: Language) {
    updateLanguage(next);
    try {
      localStorage.setItem("bingoflamingo.language", next);
    } catch {
      alert(translations["Your browser could not save the language preference."]);
    }
  }
  const t = useCallback(
    (key: Text, values: Record<string, string | number> = {}) => {
      return Object.entries(values).reduce<string>(
        (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
        language === "nl" ? translations[key] : key,
      );
    },
    [language],
  );
  return <context.Provider value={{ language, setLanguage, t }}>{children}</context.Provider>;
}

export function useLanguage() {
  const value = useContext(context);
  if (!value) throw new Error("LanguageProvider is missing.");
  return value;
}
