/** Every place that a path goes to, also with the relative steps that we write. */
export const placesOf = (d: string) => {
  const places: Array<readonly [number, number]> = []
  let [x, y] = [0, 0]
  for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = rest!.trim().split(/[\s,]+/).filter((each) => each !== "").map(Number)
    if (command === "M" || command === "L") [x, y] = [n[0]!, n[1]!]
    else if (command === "C") {
      places.push([n[0]!, n[1]!], [n[2]!, n[3]!])
      ;[x, y] = [n[4]!, n[5]!]
    } else if (command === "H") x = n[0]!
    else if (command === "V") y = n[0]!
    else if (command === "h") x += n[0]!
    else if (command === "v") y += n[0]!
    else if (command === "q") [x, y] = [x + n[2]!, y + n[3]!]
    else if (command !== "Z") throw new Error(`an unknown command ${command}`)
    places.push([x, y])
  }
  return places
}
