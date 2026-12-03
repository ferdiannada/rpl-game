package game

import "testing"

func TestRobotLevelsOptimalSolutions(t *testing.T) {
	solutions := map[int][]string{
		1: {"F", "F", "L", "F", "F"},
		2: {"F", "F", "L", "F", "F", "R", "F", "L", "F"},
		3: {"L", "F", "R", "F", "F", "F", "R", "F"},
		4: {"F", "F", "L", "F", "F", "R", "F", "F", "R", "F", "F"},
		5: {"F", "F", "F", "R", "F", "F", "L", "F", "R", "F", "F"},
	}

	for _, lvl := range GetRobotLevels() {
		cmds := solutions[lvl.Level]
		if err := SimulateRobotLevel(lvl, cmds); err != nil {
			t.Fatalf("expected optimal solution for level %d to pass, got error: %v", lvl.Level, err)
		}
	}
}

func TestRobotLevelRejectsExploits(t *testing.T) {
	levels := GetRobotLevels()

	if err := SimulateRobotLevel(levels[0], []string{"F", "F", "L", "F", "F", "F"}); err == nil {
		t.Fatal("expected overshooting target to fail")
	}

	detour3 := []string{"R", "F", "F", "L", "F", "F", "F", "L", "F", "F"}
	if err := SimulateRobotLevel(levels[2], detour3); err == nil {
		t.Fatal("expected detour exceeding max_steps on level 3 to fail")
	}

	skipKey4 := []string{"F", "F", "R", "F", "L", "F", "F", "L", "F"}
	if err := SimulateRobotLevel(levels[3], skipKey4); err == nil {
		t.Fatal("expected reaching locked target without key on level 4 to fail")
	}
}

func TestEvaluateGameFinishTimeReconciliation(t *testing.T) {
	subs := []LevelSubmission{
		{Level: 1, Commands: []string{"F", "F", "L", "F", "F"}, FailedAttempts: 0, DurationMs: 2000},
		{Level: 2, Commands: []string{"F", "F", "L", "F", "F", "R", "F", "L", "F"}, FailedAttempts: 1, DurationMs: 2000},
		{Level: 3, Commands: []string{"L", "F", "R", "F", "F", "F", "R", "F"}, FailedAttempts: 0, DurationMs: 2000},
		{Level: 4, Commands: []string{"F", "F", "L", "F", "F", "R", "F", "F", "R", "F", "F"}, FailedAttempts: 0, DurationMs: 2000},
		{Level: 5, Commands: []string{"F", "F", "F", "R", "F", "F", "L", "F", "R", "F", "F"}, FailedAttempts: 0, DurationMs: 2000},
	}

	res, err := EvaluateGameFinish(GameTypeRobotPath, subs, 303_000, false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res.TotalScore > 710 || res.TotalScore < 670 {
		t.Fatalf("expected time reconciliation to prevent inflated speed bonus, got score %d", res.TotalScore)
	}
}

func TestEvaluateGameFinishPartialTimeout(t *testing.T) {
	partial := []LevelSubmission{
		{Level: 1, Commands: []string{"F", "F", "L", "F", "F"}, FailedAttempts: 0, DurationMs: 15000},
		{Level: 2, Commands: []string{"F", "F", "L", "F", "F", "R", "F", "L", "F"}, FailedAttempts: 0, DurationMs: 25000},
	}

	// Must fail when allowPartial is false.
	if _, err := EvaluateGameFinish(GameTypeRobotPath, partial, 180_000, false); err == nil {
		t.Fatal("expected partial submission to fail when allowPartial=false")
	}

	// Must succeed when allowPartial is true (countdown expired).
	res, err := EvaluateGameFinish(GameTypeRobotPath, partial, 180_000, true)
	if err != nil {
		t.Fatalf("unexpected error on partial timeout: %v", err)
	}
	if res.CompletedCount != 2 || res.TotalScore != (185+175) {
		t.Fatalf("expected 2 completed levels with score 360, got count=%d score=%d", res.CompletedCount, res.TotalScore)
	}

	// Zero completed levels on timeout should return 0 cleanly.
	zeroRes, err := EvaluateGameFinish(GameTypeRobotPath, nil, 180_000, true)
	if err != nil || zeroRes.TotalScore != 0 || zeroRes.CompletedCount != 0 {
		t.Fatalf("expected zero timeout submission to succeed with 0 score, got %v %+v", err, zeroRes)
	}
}

func TestEvaluateBugHunterFinish(t *testing.T) {
	subs := []LevelSubmission{
		{Level: 1, SelectedBlock: "b2", SelectedFix: "b2_fix_gte", FailedAttempts: 0, DurationMs: 10000},
		{Level: 2, SelectedBlock: "b3", SelectedFix: "b3_fix_sub", FailedAttempts: 0, DurationMs: 10000},
		{Level: 3, SelectedBlock: "b2", SelectedFix: "b2_fix_and", FailedAttempts: 0, DurationMs: 10000},
		{Level: 4, SelectedBlock: "b2", SelectedFix: "b2_fix_prev", FailedAttempts: 0, DurationMs: 10000},
		{Level: 5, SelectedBlock: "b2", SelectedFix: "b2_fix_range", FailedAttempts: 0, DurationMs: 10000},
	}
	res, err := EvaluateGameFinish(GameTypeBugHunter, subs, 50_000, false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if res.TotalScore != 950 {
		t.Fatalf("expected 5*(100+90) = 950, got %d", res.TotalScore)
	}
}
