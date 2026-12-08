(() => {
  const accountScripts = [
    ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', () => window.supabase],
    ['/supabase-config.js', () => window.AN_SUPABASE],
    ['/account.js?v=20261208.learning', () => window.AN]
  ];
  let loading;
  async function account() {
    if (window.AN) return window.AN;
    for (const [src, ready] of accountScripts) {
      if (ready()) continue;
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = () => { script.remove(); reject(new Error('Could not load learning tracking')); };
        document.head.append(script);
      });
    }
    return window.AN;
  }

  async function record(event, module, item_key, details) {
    try {
      loading ??= account().catch(error => { loading = null; throw error; });
      const an = await loading;
      const metadata = {...details, tracking_version: 1, kind: event};
      await Promise.all([
        an.progress(module, item_key, 100, details.score ?? null, metadata, {silent: true}),
        an.log(event, {...metadata, module, item_key})
      ]);
    } catch (error) {
      console.warn('Learning tracking unavailable', error);
    }
  }

  window.ANLearning = {
    lesson(level, subject, id, score, max_score) {
      return record('lesson_complete', 'lesson', `${level}:${subject}:${id}`, {level, subject, score, max_score});
    },
    quiz(level, subject, quiz_id, score, max_score, extra = {}) {
      return record('quiz_attempt', 'quiz', quiz_id, {...extra, level, subject, quiz_id, score, max_score});
    },
    mock(level, mock_id, score, max_score, mode) {
      return record('mock_exam_submit', 'mock', mock_id, {level, subject: 'mixed', mock_id, score, max_score, mode});
    }
  };
})();
