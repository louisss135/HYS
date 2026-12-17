// Names, contextual barks and conversation snippets. All in English.
import { rng } from '../core/util.js';

const FIRST_M = ['Earl', 'Buck', 'Tank', 'Dwayne', 'Rusty', 'Hank', 'Duke', 'Moose', 'Bubba', 'Cletus', 'Rex', 'Jax', 'Diesel', 'Gunner', 'Boone', 'Wade', 'Colt', 'Otis', 'Merle', 'Vinnie', 'Sven', 'Ragnar', 'Bjorn', 'Klaus', 'Dmitri', 'Tito', 'Paco', 'Kenji', 'Bruno', 'Gus', 'Lou', 'Mack', 'Zeke', 'Ike', 'Floyd', 'Roscoe', 'Boris', 'Lars', 'Igor', 'Spike'];
const FIRST_F = ['Darlene', 'Roxy', 'Tammy', 'Brandi', 'Dolly', 'Raven', 'Lula', 'Jolene', 'Trixie', 'Bettie', 'Maxine', 'Valkyrie', 'Ingrid', 'Rosa', 'Kat', 'Sue', 'Candy', 'Misty', 'Harley', 'Starla'];
const NICK = ['Big', 'Lil', 'Mad', 'Iron', 'Crazy', 'Two-Beer', 'Smokin\'', 'Diesel', 'Thunder', 'Grizzly', 'Wild', 'Tiny', 'Rowdy', 'Sir', 'Mean', 'Lucky', 'Uncle', 'Captain', 'Ol\''];
export function makeName(female, arch) {
  const f = rng.pick(female ? FIRST_F : FIRST_M);
  if (rng() < 0.45) return rng.pick(NICK) + ' ' + f;
  if (arch === 'wrestler' && rng() < 0.7) return 'The ' + rng.pick(['Crusher', 'Mauler', 'Hurricane', 'Avalanche', 'Bonebreaker', 'Mountain', 'Executioner', 'Atomic Pig']);
  return f;
}

export const BARKS = {
  greet: ['Hell yeah, brother!', 'Look who rolled in!', 'Grab a cold one, friend!', 'Welcome to paradise, baby!', 'Nice boots.', 'You lost or just thirsty?', 'Sup, legend.', 'Hey there, partner!', 'Yo! You look like trouble. I like that.'],
  greetBar: ['Bartender! Another round for the new guy!', 'Pull up a stool!', 'Beer\'s cold, music\'s loud. Perfect.', 'Welcome to the best bar on Earth.'],
  chatter: [
    'My truck runs on spite and unleaded.', 'I once arm-wrestled a bear. Lost. Rematch Tuesday.', 'This bonfire\'s too small. Somebody get the tires.', 'Saw the T-rex smile at me yesterday.', 'Who parked a boat in the bar again?',
    'My doctor said cut down on beer. So I got a bigger mug.', 'You ever deep-fry a whole turkey? Inside? Me neither. Twice.', 'They say the lake\'s got a catfish the size of a canoe.', 'Mechanic says my bike\'s "a crime". Thanks, buddy.',
    'I came here for one beer. That was in 2019.', 'Best burger in the world is at that truck. Fight me.', 'If it ain\'t loud, it ain\'t living.', 'I name all my wrenches.', 'Heard there\'s a derby tonight.', 'You smell that? That\'s freedom. And gasoline.',
    'My wife said it\'s her or the monster truck. Man, I miss her.', 'Gonna get a tattoo of this exact moment.', 'Never trust a man who doesn\'t like barbecue.', 'That raptor stole my sandwich.', 'Ain\'t no party like a HELL YEAH party.',
  ],
  reply: ['Ha! Ain\'t that the truth.', 'No way.', 'Damn right!', 'You\'re full of it.', 'HELL YEAH!', 'Tell me about it.', 'Hold my beer.', 'Classic.', 'Pfft. Amateur.', 'I respect that.', 'Say that again, slower.'],
  drink: ['Ahhh. That hits the spot.', 'Cheers!', 'To bad decisions!', 'Another one!', '*BURP*', 'Smooth as a gravel road.'],
  cheer: ['HELL YEAH!', 'WOOOO!', 'GO GO GO!', 'YEAAAH BABY!', 'That\'s what I\'m talkin\' about!', 'LET\'S GOOO!', 'Do it again!'],
  impressed: ['Holy smokes!', 'Did you SEE that?!', 'Absolute legend!', 'That was insane!', 'Somebody film that!', 'You crazy son of a gun!'],
  annoyed: ['Watch it, pal!', 'Hey! Personal space!', 'You wanna go?', 'Back off, hotshot.', 'Real smooth. Jerk.', 'Do that again. I dare you.'],
  hit: ['OOF!', 'Ow! My teeth!', 'You hit like my grandma!', 'That\'s it, you\'re dead!', 'Not the face!'],
  fightStart: ['Oh, it\'s ON!', 'Square up!', 'You picked the wrong biker!', 'Let\'s dance, cupcake.'],
  fightWatch: ['FIGHT! FIGHT! FIGHT!', 'Hit him!', 'Ten bucks on the big guy!', 'Get \'im!', 'Somebody call security! Actually, don\'t.'],
  flee: ['RUN!', 'NOPE NOPE NOPE!', 'Every man for himself!', 'Not today, Jesus!', 'MY BEER!', 'Get to the trucks!'],
  dino: ['Is that... a T-REX?!', 'IT\'S LOOSE!', 'Don\'t move! It can\'t see you if you don\'t move!', 'That\'s the coolest thing I\'ve ever seen!', 'Somebody get a lasso!'],
  dinoWatch: ['Look at that beautiful monster.', 'They feed it a whole cow on Sundays.', 'I swear it winked at me.', 'Smile for the camera, big guy!'],
  music: ['THIS IS MY JAM!', 'Turn it UP!', 'Shred it!', 'Play Free Bird!', 'ENCORE!', 'Rock and roll will never die!'],
  vehicle: ['Nice ride!', 'Look at that beast!', 'Floor it!', 'That engine sounds like heaven.', 'Watch the paint!'],
  hitByCar: ['MY LEG!', 'Learn to drive!', 'I\'m suing! ...nah, that was awesome.', 'WHO GAVE YOU A LICENSE?!'],
  challenge: ['You think you\'re tough? Arm wrestle me.', 'Bet you can\'t beat me in a race.', 'Twenty bucks says I drink faster than you.', 'Let\'s see what you got, rookie.'],
  win: ['Too easy!', 'Who\'s next?!', 'Undefeated, baby!', 'Get wrecked!'],
  lose: ['Rematch! I demand a rematch!', 'I let you win.', 'My arm was asleep!', 'Respect. You\'re a beast.'],
  bartender: ['What\'ll it be?', 'Beer\'s on tap, whiskey\'s on fire.', 'No dancing on the bar. Okay, a little.', 'Tab\'s open, champ.'],
  cook: ['Order up!', 'Triple patty, extra bacon, coming right up!', 'You want fries with that? You\'re getting fries.', 'Hot and greasy, just how God intended.'],
  explosion: ['WHOA!', 'What the hell was that?!', 'Did something blow up? AWESOME.', 'My eyebrows!'],
  security: ['Keep it civil, folks.', 'Easy there.', 'I got my eye on you.', 'Move along.'],
  mechanic: ['She needs a new carburetor. And a priest.', 'Pass me the 10mm. WHO TOOK THE 10MM?!', 'Duct tape fixes everything.', 'Almost done. Two more hours.'],
  bikeFail: ['Come on, baby, start!', 'Stupid piece of junk!', 'Why won\'t you start?!', 'One more kick...'],
  bikeOk: ['THERE she is!', 'Purr like a kitten, roar like a lion!'],
  race: ['On your marks!', 'Last one there buys the beer!', 'Eat my dust!'],
  argue: ['That\'s MY parking spot!', 'You spilled my beer!', 'Say that to my face!', 'Ford is better and you know it!', 'Your mama drives a minivan!', 'Take it back!'],
};

export function bark(kind) {
  const l = BARKS[kind];
  return l ? rng.pick(l) : '';
}
