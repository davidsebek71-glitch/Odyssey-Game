// A story part of the right length for a place, shared by the clean-island tests
const STORY = 'You come down the cliff path to a ruined loom house. Half a tapestry still hangs on the frame, and a grey spider sits in the middle of it. A girl wove here once, better than anyone on the island, and she said so too loudly. The tapestry shows a goddess with an owl on her shoulder, tearing cloth in two. Under the frame lies a shuttle of pale olive wood, worn smooth. The thread on it has no end that you can find. Dust lies thick on the floor, and nobody has swept here since the weaving stopped. Wind comes in through a hole in the roof and moves the hanging cloth, so that the woven faces seem to breathe. On the wall someone has hung a row of wooden combs, each one carved with a different bird. Behind the frame there is a low door with no handle, and it will not open when you push. Whatever the weaver was proud of, and whatever it cost her, is still in this room. Read the cloth with care before you touch anything else.';
// A finished Place 1 with a choice (content/places.json), shared by the clean-island and place tests
const CHOICE = {
  place_name: 'The Loom House', x: 30, y: 40,
  story: 'You come down the cliff path to a ruined loom house. Half a tapestry still hangs on the frame, and a grey spider sits in the middle of it.\n\nA girl wove here once, better than anyone on the island, and she said so too loudly. The cloth shows a goddess with an owl on her shoulder, tearing a weaving in two.\n\nUnder the frame lies a shuttle of pale olive wood. The spider lifts one leg toward it, then toward the torn cloth, as if it is asking you for something. Wind comes through the roof, and the last threads begin to pull loose.',
  prompt: 'What do you do?',
  a_action: 'Pick up the shuttle and mend the cloth', a_reason: 'The spider seems to be asking for help, and the cloth is nearly gone.',
  a_result: 'You pass the shuttle through the torn threads, badly at first. The spider climbs onto your wrist and guides your hand. The owl in the picture seems to turn its head, and somewhere up the hill a door bangs shut.',
  a_remember: 'The cloth is mended, the spider rides with the player, and the goddess knows.',
  b_action: 'Leave the loom alone and take the shuttle', b_reason: 'A goddess tore this cloth, and mending it might make her angry at you.',
  b_result: 'You slide the shuttle into your belt and step back. The last threads let go, and the picture falls in a heap. The spider folds its legs and does not move again. Outside, the wind drops, and the path ahead is quiet.',
  b_remember: 'The cloth is ruined and the spider stays behind, but nobody is angry at the player.',
  discovery_name: 'The Olive Shuttle', discovery_line: 'A shuttle of pale olive wood, worn smooth by one weaver.',
  myth: 'Athena', borrowed: 'I borrowed the weaver who boasted and was turned into a spider. I changed it so the spider still wants to finish her cloth, and the player decides whether to help.'
};
module.exports = { STORY, CHOICE };
