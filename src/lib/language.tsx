import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ZodError } from "zod";

const translations = {
  "The flamingo is happy you're here. Which game are you playing today?":
    "De flamingo is blij dat je er bent. Welk spel speel je vandaag?",
  "Create a bingo": "Maak een bingo",
  "Numbers bingo": "Getallenbingo",
  "Custom bingo": "Eigen bingo",
  "A classic game of numbers, ready for your next party.":
    "Een klassiek getallenspel, klaar voor je volgende feestje.",
  "Turn your favorite playlist into a sing-along bingo.":
    "Maak van je favoriete afspeellijst een gezellige muziekbingo.",
  "Make it your own with words for any occasion.":
    "Maak je eigen bingo met woorden voor elke gelegenheid.",
  "Let's play bingo!": "Laten we bingo spelen!",
  "A little party in every card.": "Een feestje op iedere kaart.",
  "Create a game": "Maak een spel",
  "Your games": "Jouw spellen",
  "Remove {title} from recent games": "Verwijder {title} uit recente spellen",
  "Remove from recent games?": "Verwijderen uit recente spellen?",
  "Remove from recent games": "Verwijder uit recente spellen",
  "Remove {title} from this device? The game and shared links still work. Keep your organizer link bookmarked if you want to return.":
    "{title} verwijderen van dit apparaat? Het spel en gedeelde links blijven werken. Bewaar je spelleiderlink als bladwijzer als je wilt terugkomen.",
  "Your browser could not remove this game. Please try again.":
    "Je browser kon dit spel niet verwijderen. Probeer het opnieuw.",
  "No games yet. Let the fun begin!": "Nog geen spellen. Laat het feest beginnen!",
  "Game name": "Naam van het spel",
  "Game type": "Soort bingo",
  Numbers: "Getallen",
  "Your own words": "Eigen woorden",
  "YouTube playlist": "YouTube-afspeellijst",
  "Card size": "Kaartformaat",
  "Number range": "Getallenreeks",
  "1 to {count}": "1 tot {count}",
  "A 6×6 card needs at least 75 numbers.": "Een kaart van 6×6 heeft minstens 75 getallen nodig.",
  "Winning patterns": "Winnende patronen",
  "Completed rows and columns count together.": "Volledige rijen en kolommen tellen samen mee.",
  "Game setup": "Spel instellen",
  "Live game": "Live spelen",
  "1 row": "1 rij",
  "1 column": "1 kolom",
  "1 row or column": "1 rij of kolom",
  "{count} rows or columns": "{count} rijen of kolommen",
  "Current patterns": "Huidige patronen",
  "{count} rows": "{count} rijen",
  "{count} columns": "{count} kolommen",
  "Draw-based markings, not players' personal marks.":
    "Markeringen op basis van trekkingen, niet van spelers.",
  "View card": "Bekijk kaart",
  "Draw corrections": "Trekkingen aanpassen",
  "Search options": "Zoek opties",
  "No matching options.": "Geen passende opties.",
  "Mark next song": "Volgende nummer afstrepen",
  "Next song": "Volgend nummer",
  "Open playlist on YouTube": "Open afspeellijst op YouTube",
  "Open playlist on Spotify": "Open afspeellijst op Spotify",
  "Spotify Playlist": "Spotify-afspeellijst",
  "Imported songs": "Geïmporteerde nummers",
  "{count} songs ready in playlist order.": "{count} nummers klaar in afspeellijstvolgorde.",
  "Edit or remove songs below. Skip removed songs when playing your playlist.":
    "Pas hieronder nummers aan of verwijder ze. Sla verwijderde nummers over bij het afspelen.",
  "Song {count} label": "Naam van nummer {count}",
  "Remove song {count}": "Verwijder nummer {count}",
  "Song labels cannot be empty.": "Namen van nummers mogen niet leeg zijn.",
  "Song labels must be unique.": "Namen van nummers moeten uniek zijn.",
  "Paste a public YouTube or Spotify playlist URL. Use unique songs, keep the order unchanged, and play outside the app with shuffle off.":
    "Plak de URL van een openbare YouTube- of Spotify-afspeellijst. Gebruik unieke nummers, verander de volgorde niet en speel buiten de app af met shuffle uit.",
  Drawn: "Getrokken",
  "Card links": "Kaartlinks",
  "Edit players": "Spelers bewerken",
  "Add player": "Speler toevoegen",
  "Save players": "Spelers opslaan",
  "Card {number} player": "Speler van kaart {number}",
  "Names stay linked to their card numbers. Clear a name to remove it; card links and marks remain valid.":
    "Namen blijven gekoppeld aan hun kaartnummer. Wis een naam om die te verwijderen; kaartlinks en markeringen blijven geldig.",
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
  "Importing…": "Importeren…",
  "Flamingo is gathering your songs!": "Flamingo verzamelt je nummers!",
  "Importing your playlist…": "Je afspeellijst wordt geïmporteerd…",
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
  "Reset game": "Spel opnieuw starten",
  "Reset game?": "Spel opnieuw starten?",
  "This clears all draws and player marks for a fresh round. Cards, players, links and winning patterns stay the same. Player cards update on refresh or reconnection.":
    "Hiermee wis je alle trekkingen en markeringen voor een nieuwe ronde. Kaarten, spelers, links en winnende patronen blijven hetzelfde. Spelerskaarten worden bijgewerkt bij verversen of opnieuw verbinden.",
  Cancel: "Annuleren",
  "No draws yet": "Nog niets getrokken",
  "Mark or unmark a draw": "Markeer of verwijder een trekking",
  "Online players": "Online spelers",
  "Potential bingo!": "Mogelijke bingo!",
  "No players online yet.": "Nog geen spelers online.",
  Card: "Kaart",
  "Choose your name": "Kies je naam",
  "Find your name and tap to open your card.": "Zoek je naam en tik om je kaart te openen.",
  "Open your card": "Open je kaart",
  "Enter a card number": "Vul een kaartnummer in",
  "Open card": "Open kaart",
  "Tap the squares to mark your card.": "Tik op de vakjes om je kaart te markeren.",
  "Your marks stay on this device.": "Je markeringen blijven op dit apparaat.",
  "Row complete!": "Rij compleet!",
  "Column complete!": "Kolom compleet!",
  "Row and column complete!": "Rij en kolom compleet!",
  "Full card complete!": "Volle kaart!",
  "Loading…": "Laden…",
  "Something went wrong": "Er ging iets mis",
  "Try again": "Probeer opnieuw",
  "Game not found": "Spel niet gevonden",
  "Play your playlist outside the app with shuffle off. Keep its order unchanged, skip removed songs and mark each remaining song when it plays.":
    "Speel je afspeellijst buiten de app af met shuffle uit. Verander de volgorde niet, sla verwijderde nummers over en streep de overige nummers af wanneer ze spelen.",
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
  Close: "Sluiten",
  "Made for little moments of joy": "Gemaakt voor kleine momenten vol plezier",
  "Invalid card number.": "Ongeldig kaartnummer.",
  Theme: "Thema",
  Light: "Licht",
  Dark: "Donker",
  System: "Systeem",
  "This game has no named players yet.": "Dit spel heeft nog geen spelersnamen.",
  "Choose at least one winning pattern.": "Kies minstens één winnend patroon.",
  "Please enter a valid YouTube playlist URL.": "Vul een geldige YouTube-afspeellijst-URL in.",
  "Please enter a valid YouTube or Spotify playlist URL.":
    "Vul een geldige YouTube- of Spotify-afspeellijst-URL in.",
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
  "Could not copy automatically. Select the link below and copy it.":
    "Automatisch kopiëren is mislukt. Selecteer de link hieronder en kopieer deze.",
  "Link to copy": "Link om te kopiëren",
} as const;
export type Text = keyof typeof translations;
type Language = "en" | "nl";
const errorTranslations: Record<string, string> = {
  "Spotify credentials are not configured.": "De Spotify API-gegevens zijn niet ingesteld.",
  "Spotify authentication failed. Check the configured client ID and secret.":
    "Aanmelden bij Spotify is mislukt. Controleer de ingestelde client-ID en het clientgeheim.",
  "Spotify is rate limited. Please wait and try again.":
    "Spotify heeft te veel aanvragen ontvangen. Wacht even en probeer het opnieuw.",
  "Spotify denied access to this playlist. Make it public and check your app's playlist permissions.":
    "Spotify heeft toegang tot deze afspeellijst geweigerd. Maak deze openbaar en controleer de afspeellijstrechten van je app.",
  "Spotify playlist was not found. Check the URL and make it public.":
    "De Spotify-afspeellijst is niet gevonden. Controleer de URL en maak deze openbaar.",
  "Spotify returned an invalid access token.":
    "Spotify heeft een ongeldig toegangstoken teruggegeven.",
  "Spotify returned invalid playlist data.":
    "Spotify heeft ongeldige afspeellijstgegevens teruggegeven.",
  "Spotify playlists must contain at most 150 songs.":
    "Een Spotify-afspeellijst mag maximaal 150 nummers bevatten.",
  "Spotify playlists must contain at least one song.":
    "Een Spotify-afspeellijst moet minstens één nummer bevatten.",
  "Spotify playlists must contain songs only, without missing tracks, local files or podcasts.":
    "Spotify-afspeellijsten mogen alleen nummers bevatten, zonder ontbrekende nummers, lokale bestanden of podcasts.",
  "Spotify song titles and artists must fit within 160 characters.":
    "Spotify-titels en artiesten moeten samen binnen 160 tekens passen.",
  "Spotify playlists must contain unique songs. Remove duplicate tracks or matching titles and artists.":
    "Spotify-afspeellijsten moeten unieke nummers bevatten. Verwijder dubbele nummers of gelijke titels en artiesten.",
  "The Spotify playlist changed during import. Please import it again.":
    "De Spotify-afspeellijst is tijdens het importeren gewijzigd. Importeer deze opnieuw.",
  "A Spotify playlist with matching songs is required.":
    "Een Spotify-afspeellijst met overeenkomende nummers is vereist.",
  "Invalid winning patterns for this card size.":
    "Ongeldige winnende patronen voor dit kaartformaat.",
  "Choose more numbers for this card size.": "Kies meer getallen voor dit kaartformaat.",
  "Game not found or expired.": "Spel niet gevonden of verlopen.",
  "Organizer link required.": "De spelleiderlink is vereist.",
  "Invalid option.": "Ongeldige optie.",
  "Existing card slots cannot be removed.": "Bestaande kaartnummers kunnen niet worden verwijderd.",
  "The game changed. Refresh and try again.":
    "Het spel is gewijzigd. Vernieuw de pagina en probeer het opnieuw.",
  "Winning patterns must be unique.": "Winnende patronen mogen niet dubbel voorkomen.",
  "Options must be unique.": "Opties mogen niet dubbel voorkomen.",
  "A YouTube playlist is required.": "Een YouTube-afspeellijst is vereist.",
  "YouTube API key is not configured.": "De YouTube API-sleutel is niet ingesteld.",
  "Feedback email is not available in local mode.":
    "Feedback per e-mail is niet beschikbaar in de lokale versie.",
  "Playlists must contain at most 150 videos.":
    "Een afspeellijst mag maximaal 150 video's bevatten.",
  "Playlists must contain at most 150 available videos.":
    "Een afspeellijst mag maximaal 150 beschikbare video's bevatten.",
  "Failed to fetch": "Verbinding maken is mislukt.",
};
type LanguageContext = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: Text, values?: Record<string, string | number>) => string;
  errorMessage: (error: unknown) => string;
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
  const errorMessage = useCallback(
    (error: unknown) => {
      const message =
        error instanceof ZodError
          ? error.issues[0]?.message
          : error instanceof Error
            ? error.message
            : undefined;
      if (!message)
        return language === "nl" ? translations["Something went wrong"] : "Something went wrong";
      if (language === "en") return message;
      const count = /^At least (\d+) different options are required\.$/.exec(message)?.[1];
      if (count) return `Minstens ${count} unieke opties`;
      const spotifyStatus = /^Spotify playlist import failed \((\d+)\)\.$/.exec(message)?.[1];
      if (spotifyStatus) return `Spotify-afspeellijst importeren mislukt (${spotifyStatus}).`;
      return errorTranslations[message] ?? message;
    },
    [language],
  );
  return (
    <context.Provider value={{ language, setLanguage, t, errorMessage }}>
      {children}
    </context.Provider>
  );
}

export function useLanguage() {
  const value = useContext(context);
  if (!value) throw new Error("LanguageProvider is missing.");
  return value;
}
