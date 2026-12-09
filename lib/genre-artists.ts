import type { Genre } from "./genres";

// Our own artist list per genre. Playlists stay in genre only as far as this
// list does, so edit it freely. Names must match ReccoBeats' artist names
// exactly (case-insensitive); unmatched names are skipped.
export const GENRE_ARTISTS: Record<Genre, string[]> = {
  pop: ["Taylor Swift", "Dua Lipa", "Harry Styles", "Ariana Grande", "Ed Sheeran", "Billie Eilish", "Bruno Mars", "Olivia Rodrigo", "The Weeknd", "Lady Gaga"],
  rock: ["Foo Fighters", "The Rolling Stones", "Queen", "Arctic Monkeys", "Red Hot Chili Peppers", "Fleetwood Mac", "The Killers", "Led Zeppelin"],
  "hip-hop": ["Kendrick Lamar", "Drake", "OutKast", "J. Cole", "Missy Elliott", "A Tribe Called Quest", "Tyler, The Creator", "Eminem"],
  "R&B": ["SZA", "Frank Ocean", "Beyoncé", "Usher", "Alicia Keys", "H.E.R.", "Daniel Caesar", "Brent Faiyaz"],
  jazz: ["Miles Davis", "John Coltrane", "Norah Jones", "Ella Fitzgerald", "Chet Baker", "Herbie Hancock", "Bill Evans", "Dave Brubeck"],
  classical: ["Ludovico Einaudi", "Johann Sebastian Bach", "Wolfgang Amadeus Mozart", "Ludwig van Beethoven", "Frédéric Chopin", "Claude Debussy", "Max Richter", "Yo-Yo Ma"],
  electronic: ["Daft Punk", "Disclosure", "Calvin Harris", "ODESZA", "Fred again..", "Flume", "Avicii", "KAYTRANADA"],
  indie: ["Phoebe Bridgers", "Tame Impala", "Vampire Weekend", "Bon Iver", "The National", "Mitski", "Arcade Fire", "Beach House"],
  country: ["Dolly Parton", "Johnny Cash", "Kacey Musgraves", "Chris Stapleton", "Luke Combs", "Zach Bryan", "Carrie Underwood", "Willie Nelson"],
  metal: ["Metallica", "Iron Maiden", "Black Sabbath", "Slipknot", "System Of A Down", "Megadeth", "Avenged Sevenfold", "Gojira"],
  folk: ["Simon & Garfunkel", "Bob Dylan", "Joni Mitchell", "Fleet Foxes", "Mumford & Sons", "The Lumineers", "Nick Drake", "Iron & Wine"],
  latin: ["Bad Bunny", "Shakira", "J Balvin", "KAROL G", "ROSALÍA", "Peso Pluma", "Marc Anthony", "Daddy Yankee"],
  "k-pop": ["BTS", "BLACKPINK", "TWICE", "NewJeans", "Stray Kids", "SEVENTEEN", "IU", "Red Velvet"],
  "lo-fi": ["Nujabes", "Jinsang", "Idealism", "potsu", "Kupla", "Tomppabeats", "eevee", "j'san"],
  soul: ["Aretha Franklin", "Marvin Gaye", "Otis Redding", "Al Green", "Stevie Wonder", "Sam Cooke", "Bill Withers", "Leon Bridges"],
};
