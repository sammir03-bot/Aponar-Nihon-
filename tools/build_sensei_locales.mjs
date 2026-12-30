import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';

const output = resolve(process.argv[2], 'assets/js/sensei-locales');
const messages = {};
const window = { AponarI18n: { register(language, pack) {
  Object.assign(messages[language] ??= {}, pack);
} } };
for (const name of ['sensei-i18n', 'sensei-quiz-i18n', 'sensei-play-i18n']) {
  runInNewContext(readFileSync(new URL('../assets/js/' + name + '.js', import.meta.url), 'utf8'), { window });
}

// Order matters: join-<lang>.json ships values only (key names once, in the
// join page code), one small file per language fetched on demand, to keep
// the guest initial payload under its byte guard.
const joinKeys = ['play.pin', 'play.join', 'play.nickname', 'sensei.language',
  'sensei.error', 'play.missing', 'play.closed', 'play.removed', 'play.rate',
  'play.attempts', 'play.assignment', 'play.dueBy', 'play.maxAttempts', 'play.nameTaken',
  'play.spinNickname'];
const gameKeys = ['sensei.error', 'sensei.loading', 'sensei.students', 'quiz.question', 'quiz.true', 'quiz.false',
  'play.timer', 'play.answer', 'play.submit', 'play.clear', 'play.lobby', 'play.waiting', 'play.finished',
  'play.score', 'play.correctAnswer', 'play.correct', 'play.incorrect', 'play.leaderboard', 'play.podium',
  'play.yourRank', 'play.oneWord', 'play.yourSentence', 'play.tapInOrder', 'play.scaleHint',
  'play.responses', 'play.average', 'play.averageRank', 'play.yourResponse', 'play.classQuestions',
  'play.askQuestion', 'play.sendQuestion', 'play.showQuestion', 'play.hideQuestion', 'play.noQuestionsYet',
  'play.pollResults', 'play.rankingNote', 'play.itemsRanked', 'play.team', 'play.yourTeam',
  'play.teamLeaderboard', 'play.retryWrong', 'play.practice', 'play.practiceDone', 'play.backToResults',
  'play.paused', 'play.classAnswers', 'play.questionImage', 'play.next', 'play.finish', 'play.missing', 'play.closed', 'play.removed', 'play.rate',
  'play.attempts', 'play.assignment', 'play.dueBy', 'play.maxAttempts', 'play.attemptsUsed',
  'play.rematch', 'play.reportCard', 'play.classAverage', 'play.answersHiddenUntil', 'play.lookAtScreen',
  'play.choice', 'play.answered', 'play.progress', 'play.openProjector',
  'play.getReady', 'play.nameTaken', 'play.streak', 'play.pointsEarned',
  'play.multiHint', 'play.partial',
  'play.you', 'play.youreIn', 'play.soundOn', 'play.soundOff', 'play.youWon',
  'play.seeResults', 'play.thanksAnswer', 'play.answerLocked', 'play.pointsBehind', 'play.youLead', 'play.timeUp', 'play.teacherReconnecting', 'play.seeReview'];
function select(pack, keys) {
  return Object.fromEntries(keys.map(key => {
    if (!pack[key]) throw new Error('Missing Sensei Hub string ' + key);
    return [key, pack[key]];
  }));
}
if (Object.keys(messages).length !== 14) throw new Error('Expected 14 Sensei Hub locales');
mkdirSync(output, { recursive: true });
const joinCopy = {};
for (const [lang, pack] of Object.entries(messages)) {
  writeFileSync(resolve(output, 'join-' + lang + '.json'),
    JSON.stringify(joinKeys.map(key => select(pack, [key])[key])));
  joinCopy[lang] = select(pack, joinKeys);
  writeFileSync(resolve(output, lang + '.json'), JSON.stringify(select(pack, gameKeys)));
}
// Kept for guests whose cached join page still imports the bundled file;
// the current join page fetches join-<lang>.json and never loads this.
writeFileSync(resolve(output, 'join.js'), 'export default ' + JSON.stringify(joinCopy) + ';\n');
