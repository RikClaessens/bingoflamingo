import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ZodError } from "zod";

const translations = {
  "Welcome, Quizmaster!": "Welkom, quizmaster!",
  "The flamingo is happy you're here. Which game are you playing today?":
    "De flamingo is blij dat je er bent. Welk spel speel je vandaag?",
  "Numbers, words or music. Make every card a party.":
    "Getallen, woorden of muziek. Maak van elke kaart een feestje.",
  "Big questions, quick answers and a little friendly competition.":
    "Grote vragen, snelle antwoorden en een beetje gezellige competitie.",
  "Create a bingo": "Maak een bingo",
  "Choose your game": "Kies je spel",
  Bingo: "Bingo",
  Quiz: "Quiz",
  "Create a quiz": "Maak een quiz",
  "Build your quiz": "Stel je quiz samen",
  "Edit quiz": "Quiz bewerken",
  "Save quiz": "Quiz opslaan",
  "Quiz title": "Titel van de quiz",
  Scoring: "Puntentelling",
  "Fast answers (up to 1000 points)": "Snelle antwoorden (tot 1000 punten)",
  "Count correct answers": "Tel goede antwoorden",
  "Quiz steps": "Quizonderdelen",
  "Add question": "Vraag toevoegen",
  "Add multiple-choice question": "Meerkeuzevraag toevoegen",
  "Add open question": "Open vraag toevoegen",
  "Question type": "Vraagtype",
  "Multiple choice": "Meerkeuze",
  "Open question": "Open vraag",
  "Accepted correct answers": "Goedgekeurde antwoorden",
  "Accepted answer {number}": "Goedgekeurd antwoord {number}",
  "Remove accepted answer": "Goedgekeurd antwoord verwijderen",
  "Add accepted answer": "Goedgekeurd antwoord toevoegen",
  "Review answers": "Antwoorden nakijken",
  "No answers submitted": "Geen antwoorden ingestuurd",
  Incorrect: "Onjuist",
  "Mark incorrect": "Markeer als onjuist",
  "Mark correct": "Markeer als juist",
  "Submit grades": "Beoordeling bevestigen",
  "Type your answer on your device": "Typ je antwoord op je apparaat",
  "Your answer": "Je antwoord",
  "Submit answer": "Antwoord insturen",
  "Add at least two answers.": "Voeg ten minste twee antwoorden toe.",
  "Add at most four answers.": "Voeg maximaal vier antwoorden toe.",
  "Review all submitted answers.": "Beoordeel alle ingestuurde antwoorden.",
  "This question is not awaiting review.": "Deze vraag kan nu niet worden nagekeken.",
  "Invalid open answer.": "Ongeldig open antwoord.",
  "Add title slide": "Titelscherm toevoegen",
  "Add section": "Ronde toevoegen",
  "New section": "Nieuwe ronde",
  "Round name": "Naam van de ronde",
  "Drag question": "Vraag slepen",
  "Move section up": "Ronde omhoog",
  "Move section down": "Ronde omlaag",
  "Remove section": "Ronde verwijderen",
  "Remove section?": "Ronde verwijderen?",
  "This removes the section and all its questions.":
    "Hiermee verwijder je de ronde en alle vragen daarin.",
  "Drop here to move outside sections": "Sleep hierheen om de vraag buiten een ronde te plaatsen",
  "Invalid section contents.": "Ongeldige inhoud van de ronde.",
  "Add scoreboard": "Scorebord toevoegen",
  "Show scoreboard after this question": "Toon het scorebord na deze vraag",
  "A quiz can have at most 50 steps, including scoreboards.":
    "Een quiz kan maximaal 50 onderdelen hebben, inclusief scoreborden.",
  Question: "Vraag",
  "Title slide": "Titelscherm",
  Scoreboard: "Scorebord",
  "Slide title": "Titel van scherm",
  "Answer {letter}": "Antwoord {letter}",
  "Fill in answer C before adding answer D.": "Vul antwoord C in voordat je antwoord D toevoegt.",
  "Correct answer": "Goed antwoord",
  "Choose the correct answer": "Kies het juiste antwoord",
  "Mark answer {letter} as correct": "Markeer antwoord {letter} als juist",
  "Time limit (seconds)": "Tijdslimiet (seconden)",
  "Time limit: {seconds} seconds": "Tijdslimiet: {seconds} seconden",
  "Custom seconds": "Zelf instellen (seconden)",
  seconds: "seconden",
  "Move up": "Omhoog",
  "Move down": "Omlaag",
  "Remove step": "Onderdeel verwijderen",
  "Make quiz available": "Quiz beschikbaar maken",
  "Keep your quizmaster link safe. Anyone with it can control the quiz.":
    "Bewaar je quizmasterlink goed. Iedereen met deze link kan de quiz bedienen.",
  "Big screen": "Groot scherm",
  "Open big screen": "Open groot scherm",
  "Copy big screen link": "Kopieer link naar groot scherm",
  "Player link": "Spelerslink",
  "Online now": "Nu online",
  "Next up": "Hierna",
  "No more steps": "Geen onderdelen meer",
  "Show correct answer": "Toon het goede antwoord",
  "YouTube fragment": "YouTube-fragment",
  "Show fragment": "Toon fragment",
  "Show a YouTube fragment before the correct answer":
    "Toon een YouTube-fragment voor het goede antwoord",
  "YouTube video URL": "URL van YouTube-video",
  "Start time (seconds)": "Starttijd (seconden)",
  "Fragment duration (seconds)": "Duur van het fragment (seconden)",
  "Enter a valid YouTube video URL.": "Vul een geldige URL van een YouTube-video in.",
  "If playback doesn't start, press play on the video. Sound may require a click.":
    "Start de video met de afspeelknop als deze niet vanzelf begint. Geluid kan een klik vereisen.",
  "Next step": "Volgend onderdeel",
  "Start quiz": "Start de quiz",
  "Show answers": "Toon antwoorden",
  Instant: "Direct",
  "After a delay": "Na een vertraging",
  Quizmaster: "Quizmaster",
  "Answers appear after": "Antwoorden verschijnen na",
  "Answers appear together with the question.": "Antwoorden verschijnen samen met de vraag.",
  "Answers appear when you press “Show answers”.":
    "Antwoorden verschijnen zodra je op “Toon antwoorden” drukt.",
  "Applies from the next question.": "Geldt vanaf de volgende vraag.",
  "Answers are hidden": "Antwoorden zijn verborgen",
  "Answers coming up…": "Antwoorden komen eraan…",
  "Waiting for answers": "Wachten op antwoorden",
  answered: "hebben geantwoord",
  "Waiting for the quizmaster": "Wachten op de quizmaster",
  "Join the quiz": "Doe mee met de quiz",
  "Your name": "Je naam",
  Join: "Meedoen",
  "You are in!": "Je doet mee!",
  "Look at the big screen": "Kijk naar het grote scherm",
  "Answer locked in!": "Antwoord opgeslagen!",
  "You joined after this question began. Get ready for the next one!":
    "Je deed mee nadat deze vraag begon. Maak je klaar voor de volgende!",
  "Correct!": "Goed!",
  "Time's up!": "De tijd is om!",
  "Quiz finished": "Quiz afgelopen",
  "Join at": "Doe mee via",
  "players online": "spelers online",
  "Get ready!": "Maak je klaar!",
  Answers: "Antwoorden",
  "Answer results": "Antwoordresultaten",
  "Reset quiz": "Quiz opnieuw starten",
  "Reset quiz?": "Quiz opnieuw starten?",
  "This clears scores, answers and progress. Players, quiz content and links stay the same.":
    "Hiermee wis je scores, antwoorden en voortgang. Spelers, quizinhoud en links blijven hetzelfde.",
  "{count} places up": "{count} plaatsen gestegen",
  "{count} places down": "{count} plaatsen gedaald",
  "{count} place up": "{count} plaats gestegen",
  "{count} place down": "{count} plaats gedaald",
  "{count} players": "{count} spelers",
  "Your position": "Jouw positie",
  Correct: "Goed",
  "No players yet": "Nog geen spelers",
  Live: "Live",
  Reconnecting: "Opnieuw verbinden",
  "You need your secret quizmaster link to control this quiz.":
    "Je hebt je geheime quizmasterlink nodig om deze quiz te bedienen.",
  Points: "Punten",
  "Show all": "Toon alles",
  "Show less": "Toon minder",
  Preview: "Voorbeeld",
  "Add at least one step.": "Voeg minstens één onderdeel toe.",
  "Your browser could not save your player session. Keep this page open.":
    "Je browser kon je spelerssessie niet opslaan. Houd deze pagina open.",
  "Your browser could not load your player session.": "Je browser kon je spelerssessie niet laden.",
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
  "Winning patterns": "Winnende patronen",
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
  "Quiz not found or expired.": "Quiz niet gevonden of verlopen.",
  "This quiz is full.": "Deze quiz zit vol.",
  "This quiz has finished.": "Deze quiz is afgelopen.",
  "The quiz has already started.": "De quiz is al begonnen.",
  "Player link required.": "De spelerssessie is vereist.",
  "Wait for the question to finish.": "Wacht tot de vraag is afgelopen.",
  "The quiz has finished.": "De quiz is afgelopen.",
  "This question is not accepting answers.": "Deze vraag accepteert geen antwoorden meer.",
  "You joined after this question began.": "Je deed mee nadat deze vraag begon.",
  "You have already answered.": "Je hebt al geantwoord.",
  "Invalid answer.": "Ongeldig antwoord.",
  "Choose a filled-in answer as the correct answer.":
    "Kies een ingevuld antwoord als het juiste antwoord.",
  "This question has changed.": "Deze vraag is gewijzigd.",
  "The quiz has changed. Please try again.": "De quiz is gewijzigd. Probeer het opnieuw.",
  "The quiz is busy. Please try again.": "De quiz is druk. Probeer het opnieuw.",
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
  "Game not found or expired.": "Spel niet gevonden of verlopen.",
  "Organizer link required.": "De spelleiderlink is vereist.",
  "Invalid option.": "Ongeldige optie.",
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
