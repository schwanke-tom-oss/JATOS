import { Path } from "scripting"

// Bild und Angaben kommen aus dem Ordner "Scriptable" in iCloud Drive.
// Eine Kopie liegt im App-Ordner, falls das Widget den fremden Ordner gerade nicht öffnen kann.
export type Stand = {
  am: number
  lauf: number | null
  timer: { x: number; y: number; ende: number } | null
}

const EIGEN = FileManager.appGroupDocumentsDirectory
const MERKER = Path.join(EIGEN, "mein-tag-ordner.txt")
export const BILD = Path.join(EIGEN, "mein-tag-blau.jpg")
const ANGABEN = Path.join(EIGEN, "mein-tag-blau.json")

export function merkeOrdner(name: string) {
  FileManager.writeAsStringSync(MERKER, name)
}

function ordner(): string | null {
  if (!FileManager.existsSync(MERKER)) return null
  return FileManager.bookmarkedPath(FileManager.readAsStringSync(MERKER)) || null
}

/** Holt das neueste Bild aus dem Ordner. Gibt null zurück, wenn es geklappt hat, sonst den Grund. */
export async function holeNeu(): Promise<string | null> {
  try {
    const o = ordner()
    if (!o) return "Der Ordner Scriptable ist noch nicht ausgewählt."
    const bild = Path.join(o, "mein-tag-blau.jpg")
    const angaben = Path.join(o, "mein-tag-blau.json")
    if (!FileManager.existsSync(bild) || !FileManager.existsSync(angaben)) {
      return "Im gewählten Ordner liegt noch kein Bild von Mein Tag."
    }
    const text = FileManager.readAsStringSync(angaben)
    JSON.parse(text)
    const daten = FileManager.readAsDataSync(bild)
    FileManager.writeAsDataSync(BILD, daten)
    FileManager.writeAsStringSync(ANGABEN, text)
    return null
  } catch (e) {
    return String(e)
  }
}

export function stand(): Stand | null {
  try {
    if (!FileManager.existsSync(BILD) || !FileManager.existsSync(ANGABEN)) return null
    return JSON.parse(FileManager.readAsStringSync(ANGABEN))
  } catch {
    return null
  }
}
