-- New reminder messages: each now has its own title, more personality and an emoji.
-- Messages never mention weight, body shape or guilt, and never claim something a friend did not do.
-- Placeholders: {name} {streak} {next} {gems} {friend} {rank} {gap}. {next} is the day a set today would reach.

alter table public.message_templates
  add column title text check (char_length(title) <= 60),       -- null for the weekly line, which joins another message
  add column min_streak int not null default 0;                 -- keeps "0 days in a row" from being sent
alter table public.notification_log add column title text;

delete from public.message_templates;
insert into public.message_templates (type, tone, title, text, min_streak) values
-- workout, friendly
('workout', 'friendly', '👋 Psst, {name}', 'Your stone for today is still a pebble. One short walk fixes that.', 0),
('workout', 'friendly', '🪨 Reserved for you', 'There''s a gap on top of your cairn, exactly one set wide.', 0),
('workout', 'friendly', '✅ Small plan, big tick', 'One set. That''s the whole plan. Done before the kettle boils.', 0),
('workout', 'friendly', '🎧 One song', 'Press play, move until it ends, log it. That''s today sorted.', 0),
('workout', 'friendly', '🔥 {streak} days and counting', 'Day {next} only needs one set. Shall we?', 2),
('workout', 'friendly', '🚶 The outdoors says hi', 'It''s free, it''s open, and it has plenty of room for a walk.', 0),
('workout', 'friendly', '🏗️ Building works today', 'Site: your cairn. Materials: one set. Builder: you, {name}.', 0),
('workout', 'friendly', '🫖 Kettle on? Plank on.', 'See who gives up first. Tea tastes better after.', 0),
('workout', 'friendly', '⏰ Right on time', 'Shoes, water, go. Ten minutes and today has its stone.', 0),
('workout', 'friendly', '🎲 Can''t decide?', 'Walk, push-ups, plank or squats. Close your eyes and pick one.', 0),
('workout', 'friendly', '🌱 Tiny counts', 'Five squats is still squats. Log them and your cairn grows.', 0),
('workout', 'friendly', '📈 Quietly impressive', '{streak} days in a row. Add one more while it feels easy.', 2),
('workout', 'friendly', '🧦 Step one: socks', 'Step two: any set you like. Step three doesn''t exist.', 0),
('workout', 'friendly', '🤝 Deal?', 'You bring ten minutes, your cairn brings a shiny new stone.', 0),
('workout', 'friendly', '🌤️ Quick change of scene', 'Once around the block, then back to whatever this was.', 0),
('workout', 'friendly', '💫 Future you called', 'They said thanks for the set you''re about to do.', 0),
-- workout, cheeky
('workout', 'cheeky', '💔 We need to talk', 'It''s about the floor. It misses your push-ups.', 0),
('workout', 'cheeky', '👀 Your squats are here', 'They''ve been waiting politely. The politeness is running out.', 0),
('workout', 'cheeky', '🛵 Your plank is on its way', 'Extra wobble, no toppings. Please meet it at the floor.', 0),
('workout', 'cheeky', '🛋️ A note from the sofa', 'Go. I''ll keep your spot warm. Love, Sofa.', 0),
('workout', 'cheeky', '🔥 Your streak turned {streak}', 'They grow up so fast. Feed it a set.', 2),
('workout', 'cheeky', '📢 Breaking news', 'Local legend {name} about to do ten squats. More as it happens.', 0),
('workout', 'cheeky', '🪨 A stone walks into a bar', 'Bar''s closed. It''s waiting on your cairn instead. One set, please.', 0),
('workout', 'cheeky', '☕ Chai can wait', 'Ten push-ups first. It''ll taste like a trophy.', 0),
('workout', 'cheeky', '🎬 Plot twist', 'You do a one minute plank and feel smug all day.', 0),
('workout', 'cheeky', '🧲 Gravity''s at it again', 'Show it who''s boss. Squats work nicely.', 0),
('workout', 'cheeky', '📱 Put me down', 'Seriously. Plank first, scroll later. I''ll still be here.', 0),
('workout', 'cheeky', '🏃 Run, {name}!', 'Or walk. Walking''s fine. I panicked.', 0),
('workout', 'cheeky', '🤫 Secret mission', 'Twenty squats. Tell no one. Log everything.', 0),
('workout', 'cheeky', '🧮 Quick maths', '1 set = 1 stone = day {next}. The numbers are on your side.', 1),
('workout', 'cheeky', '🎤 This is your song', 'So plank through it. Dramatic face optional.', 0),
('workout', 'cheeky', '🥇 And now, live', '{name} approaches the mat. The crowd (one houseplant) goes wild.', 0),
('workout', 'cheeky', '🙃 Chalo, {name}', 'Shoes on. The block has been asking about you.', 0),
('workout', 'cheeky', '🐢 No speed cameras here', 'Take the slowest lap in town. It still counts.', 0),
-- workout, coach
('workout', 'coach', '⏱️ Session time', 'Three sets. Short rests. Then you''re done.', 0),
('workout', 'coach', '🎯 Today''s target', 'One exercise, three rounds. Pick it and start.', 0),
('workout', 'coach', '🔥 Day {next} is open', 'First set now. Momentum does the rest.', 1),
('workout', 'coach', '🧱 Stone by stone', 'That''s how it''s built. Put today''s down.', 0),
('workout', 'coach', '📋 Your programme', '15 squats. Rest a minute. Repeat twice.', 0),
('workout', 'coach', '🚶 30 minute walk', 'Steady pace, shoulders loose. Log the distance.', 0),
('workout', 'coach', '🧘 One minute plank', 'Brace, breathe, eyes down. Go when ready.', 0),
('workout', 'coach', '💪 Push-ups, slow ones', 'Three seconds down, one up. Quality first.', 0),
('workout', 'coach', '🔁 Same standard', '{streak} days running. Do the first set before you think.', 2),
('workout', 'coach', '🚦 Green light', 'Warm up for two minutes, then your first set.', 0),
('workout', 'coach', '🧠 Don''t negotiate', 'Start with five reps. Decide after that.', 0),
('workout', 'coach', '⚡ Quick circuit', '10 push-ups, 15 squats, 30 second plank. Once is enough.', 0),
('workout', 'coach', '📌 One thing today', 'Choose it. Finish it. Log it.', 0),
('workout', 'coach', '🪜 Next step up', 'Your last number plus one. That''s all.', 0),
('workout', 'coach', '🌬️ Fresh air set', 'Walk out for ten minutes, turn, walk back.', 0),
('workout', 'coach', '🏁 Start line', 'Set a ten minute timer. Work until it rings.', 0),
-- done, friendly
('done', 'friendly', '🎉 Already done!', 'You beat the reminder, {name}. Enjoy the rest of your day.', 0),
('done', 'friendly', '🪨 Stone placed', 'Today''s is in, and it looks good up there.', 0),
('done', 'friendly', '🌟 Ahead of schedule', 'Nothing left to do but feel pleased.', 0),
('done', 'friendly', '🔥 {streak} days strong', 'Today''s already counted. See you tomorrow.', 2),
-- done, cheeky
('done', 'cheeky', '😎 Show-off', 'Done before I even asked. Carry on.', 0),
('done', 'cheeky', '📜 I had a whole speech', 'Three jokes and a metaphor. You logged first. Rude.', 0),
('done', 'cheeky', '🫡 Reminder out of a job', '{name} already logged. I''ll see myself out.', 0),
('done', 'cheeky', '👑 Smug mode unlocked', 'Stone placed. You may now mention it casually to everyone.', 0),
-- done, coach
('done', 'coach', '✅ Work logged', 'Good. Drink some water and recover.', 0),
('done', 'coach', '🔒 Day {streak} secured', 'Nothing more needed today.', 1),
('done', 'coach', '📊 Target met', 'Early, too. Keep that habit.', 0),
('done', 'coach', '👏 Done', 'Same again tomorrow.', 0),
-- rest, friendly
('rest', 'friendly', '💎 Feet up, {name}', 'A gem is holding your streak today. Enjoy it.', 0),
('rest', 'friendly', '🛌 Official rest day', 'Your cairn is safe. See you tomorrow.', 0),
('rest', 'friendly', '🌿 Nothing to do today', 'That''s the plan, and it''s a good one.', 0),
('rest', 'friendly', '💎 Gem on duty', 'Gems left: {gems}. Rest well.', 0),
-- rest, cheeky
('rest', 'cheeky', '🛋️ Professional lounging', 'Your gem is covering the shift.', 0),
('rest', 'cheeky', '💎 Your gem clocked in', 'So you don''t have to. Put your feet somewhere nice.', 0),
('rest', 'cheeky', '😴 Do not disturb', 'Athlete resting. Streak still {streak}.', 1),
('rest', 'cheeky', '🍿 Rest day rules', '1. Sit. 2. That''s it.', 0),
-- rest, coach
('rest', 'coach', '🔋 Recovery day', 'Rest is training too. Back at it tomorrow.', 0),
('rest', 'coach', '💧 Rest, water, sleep', 'Streak held at {streak}. Come back fresh.', 1),
('rest', 'coach', '📅 Planned pause', 'Good call. Gems left: {gems}.', 0),
('rest', 'coach', '🧊 Cool down day', 'Stretch if you like. Nothing to log.', 0),
-- risk, friendly
('risk', 'friendly', '🌙 Still time tonight', 'One small set keeps your {streak}-day streak glowing.', 0),
('risk', 'friendly', '🕯️ Keep the light on', 'Your {streak}-day streak would love one set.', 0),
('risk', 'friendly', '🪨 One stone before bed', 'A quick walk or a plank will do it.', 0),
('risk', 'friendly', '⏳ Two minutes, {name}', 'That''s one plank and a safe streak.', 0),
('risk', 'friendly', '🧣 Evening stroll?', 'Around the block and back. Streak safe.', 0),
('risk', 'friendly', '💛 Nearly there', 'Today''s missing one set. Any kind, any size.', 0),
-- risk, cheeky
('risk', 'cheeky', '🥺 Your streak is staring', '{streak} days old, full puppy eyes. One plank, please.', 2),
('risk', 'cheeky', '🚨 Streak on the loose', 'Last seen near day {streak}. Catch it with ten squats.', 0),
('risk', 'cheeky', '📞 Plank is calling', 'It says it''ll only take a minute. For once, that''s true.', 0),
('risk', 'cheeky', '🍿 Between episodes?', 'Ten push-ups before the next one. Then press play.', 0),
('risk', 'cheeky', '🌚 The moon''s done its lap', 'Your turn. Round the block counts.', 0),
('risk', 'cheeky', '🎭 Tonight''s drama', 'Will {name} save the streak? One set to find out.', 0),
-- risk, coach
('risk', 'coach', '⏰ Evening check', 'Nothing logged yet. One set closes the day.', 0),
('risk', 'coach', '🛡️ Protect day {streak}', 'Five minutes now. Pick one exercise.', 0),
('risk', 'coach', '🎬 Finish the day', 'One set, done properly.', 0),
('risk', 'coach', '🔥 Streak open: {streak}', 'Close it with 15 squats.', 0),
('risk', 'coach', '📍 Last set of the day', 'Plank, one minute. Then rest.', 0),
('risk', 'coach', '🧭 Back on course', 'Ten push-ups. Log them. Lights out.', 0),
-- gem, friendly
('gem', 'friendly', '💎 A gem caught you', 'It covered yesterday, so your streak is safe. Gems left: {gems}.', 0),
('gem', 'friendly', '🛟 Soft landing', 'A gem stepped in yesterday. Your cairn is still standing.', 0),
('gem', 'friendly', '💎 Streak held at {streak}', 'Thanks to a gem. Add a stone today?', 0),
('gem', 'friendly', '🌤️ All covered', 'A gem took care of yesterday. Today''s all yours.', 0),
-- gem, cheeky
('gem', 'cheeky', '🦸 Your gem has a cape', 'It saved your streak yesterday. Gems left: {gems}.', 0),
('gem', 'cheeky', '🧾 Receipt: 1 gem', 'Item: one quiet day. Gems left: {gems}.', 0),
('gem', 'cheeky', '🪄 Now you see it', 'A gem vanished, your streak didn''t. Still {streak}.', 0),
('gem', 'cheeky', '💅 Your gem did the work', 'It would like today off. Over to you.', 0),
-- gem, coach
('gem', 'coach', '💎 Gem used', 'Yesterday''s covered. Gems left: {gems}. Get a set in today.', 0),
('gem', 'coach', '🔄 Go again', 'Streak held at {streak} by a gem. One set today.', 0),
('gem', 'coach', '🧮 Gems left: {gems}', 'One covered yesterday. Today, a set will do.', 0),
('gem', 'coach', '🛡️ Streak protected', 'A gem bought you a day. Use this one.', 0),
-- nudge, friendly
('nudge', 'friendly', '👋 {friend} nudged you', 'A few minutes is all it takes to add today''s stone.', 0),
('nudge', 'friendly', '💌 Nudge from {friend}', 'Delivered with care. Fancy a quick set?', 0),
('nudge', 'friendly', '🪨 {friend} left a pebble', 'It''s a nudge. Add a stone of your own?', 0),
('nudge', 'friendly', '🙌 {friend} is cheering', 'Any set counts. Show them what you''ve got.', 0),
('nudge', 'friendly', '🫶 A nudge from {friend}', 'Go on, make both your cairns proud.', 0),
('nudge', 'friendly', '🌟 {friend} is rooting for you', 'So is your cairn. One set?', 0),
-- nudge, cheeky
('nudge', 'cheeky', '👉 Poke! It''s {friend}', 'That was on purpose. Squats are the polite reply.', 0),
('nudge', 'cheeky', '🫵 {friend} chose you', 'Out of everyone. Mostly for push-ups.', 0),
('nudge', 'cheeky', '🥊 {friend} threw a nudge', 'You bring the plank.', 0),
('nudge', 'cheeky', '🔔 Ding dong, it''s {friend}', 'They won''t leave until you log a set. (They might.)', 0),
('nudge', 'cheeky', '😏 {friend} nudged you', 'Letting that slide? Ten push-ups says no.', 0),
('nudge', 'cheeky', '📣 {friend} said your name', 'In a go-and-do-some-squats kind of way.', 0),
-- nudge, coach
('nudge', 'coach', '📣 {friend} called your set', 'Answer with one. Go.', 0),
('nudge', 'coach', '🤜 Nudge from {friend}', 'First set in the next five minutes.', 0),
('nudge', 'coach', '🏆 {friend} wants a contest', 'Give them one. Log today.', 0),
('nudge', 'coach', '⏱️ {friend} started the clock', 'One exercise, now.', 0),
('nudge', 'coach', '💪 {friend} nudged you', 'Fifteen squats is a strong reply.', 0),
('nudge', 'coach', '🔥 {friend} turned up the heat', 'Match it. One set.', 0),
-- weekly, friendly
('weekly', 'friendly', null, '🏅 Last week: {rank}, {gap} points from the top.', 0),
('weekly', 'friendly', null, '✨ You came {rank} last week, {gap} points off the top. New week, clean board.', 0),
('weekly', 'friendly', null, '🙂 {rank} last week, with {gap} points to find.', 0),
-- weekly, cheeky
('weekly', 'cheeky', null, '🍿 Last week: {rank}, {gap} points off the top. The sequel starts now.', 0),
('weekly', 'cheeky', null, '👟 {rank} last week. {gap} points is nothing a few walks can''t fix.', 0),
('weekly', 'cheeky', null, '😏 You came {rank}, {gap} points back. The leader is getting comfortable.', 0),
-- weekly, coach
('weekly', 'coach', null, '📊 Last week: {rank}, {gap} points back. Close it.', 0),
('weekly', 'coach', null, '🎯 {rank} last week, {gap} points back. Win Monday first.', 0),
('weekly', 'coach', null, '🗓️ Finished {rank}. Gap: {gap} points. Plan three strong days.', 0),
-- weekly_top, friendly
('weekly_top', 'friendly', null, '👑 You won last week. Congratulations!', 0),
('weekly_top', 'friendly', null, '🥇 Top of the board last week. Well done.', 0),
-- weekly_top, cheeky
('weekly_top', 'cheeky', null, '👑 You won last week. Everyone else is plotting.', 0),
('weekly_top', 'cheeky', null, '🥇 First last week. Try to look surprised.', 0),
-- weekly_top, coach
('weekly_top', 'coach', null, '🥇 Top last week. Defend it.', 0),
('weekly_top', 'coach', null, '👑 Winner last week. New board, same standard.', 0);

-- A message does not repeat for the same user within 14 days.
drop function internal.pick_template(uuid, text, text, date);
create function internal.pick_template(p_user uuid, p_type text, p_tone text, p_date date, p_streak int default 0)
returns table (id int, title text, text text)
language sql stable security definer set search_path = public as $$
  select t.id, t.title, t.text from public.message_templates t
  where t.type = p_type and t.tone = p_tone and t.min_streak <= p_streak
  order by exists (select 1 from public.notification_log n
                   where n.user_id = p_user and n.template_id = t.id and n.local_date > p_date - 14),
           (select max(n.local_date) from public.notification_log n
            where n.user_id = p_user and n.template_id = t.id) nulls first,
           random()
  limit 1 $$;

-- One jsonb row per device that should receive the message. The type lets the phone treat a nudge differently.
drop function internal.emit(bigint, uuid, text, text);
create function internal.emit(p_log_id bigint, p_user uuid, p_type text, p_title text, p_body text, p_url text default '/?log=1')
returns setof jsonb language sql security definer set search_path = public as $$
  select jsonb_build_object('log_id', p_log_id, 'user_id', p_user, 'sub_id', s.id, 'endpoint', s.endpoint,
         'p256dh', s.p256dh, 'auth', s.auth, 'type', p_type, 'title', coalesce(p_title, 'SteppingStones'), 'body', p_body, 'url', p_url)
  from public.push_subscriptions s where s.user_id = p_user $$;

create or replace function public.plan_notifications() returns setof jsonb
language plpgsql security definer set search_path = public, internal as $$
declare
  u record; nz record; gm record;
  now_ts timestamptz := internal.clock();
  lts timestamp; ld date; secs int; wd int; wsecs int; quiet boolean; sent_n int;
  v_logged boolean; v_paused boolean; v_streak int; v_gems int;
  tpl record; wtpl record; v_title text; v_body text; v_wbody text; log_id bigint; vars jsonb; kind text;
  v_rank int; top_pts numeric; my_pts numeric; prev_ws date; fr_count int;
begin
  -- nudges that waited for a quiet day to pass are dropped
  update public.notification_log set status = 'failed'
  where type = 'nudge' and status = 'pending' and local_date < ((now_ts at time zone 'UTC')::date - 2);

  for u in
    select p.user_id, p.timezone, p.display_name, np.tone, np.quiet_start, np.quiet_end, np.types_on
    from public.profiles p join public.notification_prefs np on np.user_id = p.user_id
    where exists (select 1 from public.push_subscriptions s where s.user_id = p.user_id)
  loop
    lts := now_ts at time zone u.timezone;
    ld := lts::date;
    secs := extract(epoch from lts::time)::int;
    wd := extract(isodow from lts)::int;
    quiet := case when u.quiet_start <= u.quiet_end
                  then lts::time >= u.quiet_start and lts::time < u.quiet_end
                  else lts::time >= u.quiet_start or lts::time < u.quiet_end end;
    -- at most 3 messages a day, nudges included
    select count(*) into sent_n from public.notification_log
    where user_id = u.user_id and local_date = ld and status = 'sent';

    v_logged := exists (select 1 from public.workout_sets where user_id = u.user_id and local_date = ld);
    v_paused := exists (select 1 from public.planned_pauses where user_id = u.user_id and local_date = ld);
    v_streak := internal.streak_now(u.user_id);
    v_gems := internal.gem_balance(u.user_id);
    vars := jsonb_build_object('name', u.display_name, 'streak', v_streak, 'next', v_streak + 1, 'gems', v_gems);

    -- 1. friend nudges (not in quiet hours)
    if 'nudge' = any (u.types_on) and not quiet then
      for nz in select id, title, body from public.notification_log
                where user_id = u.user_id and type = 'nudge' and status = 'pending' order by id
      loop
        exit when sent_n >= 3;
        update public.notification_log set status = 'sent', sent_at = now_ts where id = nz.id;
        return query select * from internal.emit(nz.id, u.user_id, 'nudge', nz.title, nz.body);
        sent_n := sent_n + 1;
      end loop;
    end if;

    -- 2. a gem was spent on a missed day (not in quiet hours, not before 08:00)
    if 'gem' = any (u.types_on) and not quiet and secs >= 8 * 3600 then
      for gm in select covers_date from public.gem_ledger
                where user_id = u.user_id and reason = 'auto' and covers_date >= ld - 2
                  and not exists (select 1 from public.notification_log n
                                  where n.user_id = u.user_id and n.type = 'gem' and n.local_date = gem_ledger.covers_date)
      loop
        exit when sent_n >= 3;
        select * into tpl from internal.pick_template(u.user_id, 'gem', u.tone, ld, v_streak);
        continue when tpl.id is null;
        v_title := internal.render(tpl.title, vars);
        v_body := internal.render(tpl.text, vars);
        insert into public.notification_log (user_id, type, template_id, local_date, status, title, body, sent_at)
        values (u.user_id, 'gem', tpl.id, gm.covers_date, 'sent', v_title, v_body, now_ts)
        on conflict do nothing returning id into log_id;
        continue when log_id is null;
        return query select * from internal.emit(log_id, u.user_id, 'gem', v_title, v_body);
        sent_n := sent_n + 1;
      end loop;
    end if;

    -- 3. the workout-time message. A workout planned inside quiet hours still gets its reminder.
    wsecs := coalesce((select extract(epoch from workout_time)::int from public.schedules
                       where user_id = u.user_id and weekday = wd), 18 * 3600);
    if 'workout' = any (u.types_on) and sent_n < 3 and secs >= wsecs and secs < wsecs + 5400 then
      kind := case when v_paused then 'rest' when v_logged then 'done' else 'workout' end;
      select * into tpl from internal.pick_template(u.user_id, kind, u.tone, ld, v_streak);
      if tpl.id is not null then
        v_title := internal.render(tpl.title, vars);
        v_body := internal.render(tpl.text, vars);
        -- Monday: join last week's result to the message
        if wd = 1 and 'weekly' = any (u.types_on) then
          prev_ws := internal.monday_of(ld) - 7;
          select count(*) into fr_count from public.friendships f
          where f.status = 'active' and (f.user_a = u.user_id or f.user_b = u.user_id);
          if fr_count > 0 then
            my_pts := internal.week_points(u.user_id, prev_ws);
            select coalesce(max(internal.week_points(p.user_id, prev_ws)), 0) into top_pts
            from public.profiles p where internal.are_friends(u.user_id, p.user_id);
            select 1 + count(*) into v_rank from public.profiles p
            where internal.are_friends(u.user_id, p.user_id) and internal.week_points(p.user_id, prev_ws) > my_pts;
            select * into wtpl from internal.pick_template(u.user_id,
              case when v_rank = 1 then 'weekly_top' else 'weekly' end, u.tone, ld);
            if wtpl.id is not null then
              v_wbody := internal.render(wtpl.text, jsonb_build_object('rank', internal.ordinal(v_rank),
                'gap', round(greatest(top_pts - my_pts, 0))::int));
              v_body := v_body || ' ' || v_wbody;
            end if;
          end if;
        end if;
        insert into public.notification_log (user_id, type, template_id, local_date, status, title, body, sent_at)
        values (u.user_id, 'workout', tpl.id, ld, 'sent', v_title, v_body, now_ts)
        on conflict do nothing returning id into log_id;
        if log_id is not null then
          return query select * from internal.emit(log_id, u.user_id, 'workout', v_title, v_body);
          sent_n := sent_n + 1;
        end if;
      end if;
      log_id := null;
    end if;

    -- 4. evening warning, only if nothing is logged and the streak is at risk
    if 'risk' = any (u.types_on) and sent_n < 3 and not quiet and secs >= 20.5 * 3600 and secs < 22.5 * 3600
       and not v_logged and not v_paused and v_streak > 0 then
      select * into tpl from internal.pick_template(u.user_id, 'risk', u.tone, ld, v_streak);
      if tpl.id is not null then
        v_title := internal.render(tpl.title, vars);
        v_body := internal.render(tpl.text, vars);
        insert into public.notification_log (user_id, type, template_id, local_date, status, title, body, sent_at)
        values (u.user_id, 'risk', tpl.id, ld, 'sent', v_title, v_body, now_ts)
        on conflict do nothing returning id into log_id;
        if log_id is not null then
          return query select * from internal.emit(log_id, u.user_id, 'risk', v_title, v_body);
          sent_n := sent_n + 1;
        end if;
        log_id := null;
      end if;
    end if;
  end loop;
end $$;

create or replace function public.nudge(p_friend uuid) returns jsonb
language plpgsql security definer set search_path = public, internal as $$
declare
  uid uuid := auth.uid(); fr public.profiles; me public.profiles; lt date; tpl record; v_body text; recent int;
begin
  select * into me from public.profiles where user_id = uid;
  if not found then raise exception 'Finish sign-up first'; end if;
  if not internal.are_friends(uid, p_friend) then raise exception 'You can only nudge friends'; end if;
  select * into fr from public.profiles where user_id = p_friend;
  lt := (internal.clock() at time zone fr.timezone)::date;
  if exists (select 1 from public.workout_sets where user_id = p_friend and local_date = lt) then
    return jsonb_build_object('ok', false, 'error', fr.display_name || ' has already logged today.');
  end if;
  select count(*) into recent from public.notification_log
  where from_user = uid and type = 'nudge' and local_date >= lt - 1;
  if recent >= 10 then return jsonb_build_object('ok', false, 'error', 'That is enough nudges for today.'); end if;

  select * into tpl from internal.pick_template(p_friend,
    'nudge', coalesce((select tone from public.notification_prefs where user_id = p_friend), 'friendly'), lt);
  v_body := internal.render(tpl.text, jsonb_build_object('friend', me.display_name));
  begin
    insert into public.notification_log (user_id, from_user, type, template_id, local_date, status, title, body)
    values (p_friend, uid, 'nudge', tpl.id, lt, 'pending',
            internal.render(tpl.title, jsonb_build_object('friend', me.display_name)), v_body);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'You already nudged ' || fr.display_name || ' today.');
  end;
  return jsonb_build_object('ok', true);
end $$;
