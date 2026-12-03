package game

type Point struct {
	X int `json:"x"`
	Y int `json:"y"`
}

type Direction string

const (
	DirNorth Direction = "N"
	DirEast  Direction = "E"
	DirSouth Direction = "S"
	DirWest  Direction = "W"
)

type RobotLevel struct {
	Level     int       `json:"level"`
	Title     string    `json:"title"`
	GridSize  int       `json:"grid_size"`
	Start     Point     `json:"start"`
	StartDir  Direction `json:"start_dir"`
	Target    Point     `json:"target"`
	Key       *Point    `json:"key,omitempty"`
	Obstacles []Point   `json:"obstacles"`
	MaxSteps  int       `json:"max_steps"`
}

type BugHunterLevel struct {
	Level          int    `json:"level"`
	Title          string `json:"title"`
	BuggyBlockID   string `json:"-"`
	CorrectFixID   string `json:"-"`
}

const (
	GameTypeRobotPath = "robot_path"
	GameTypeBugHunter = "bug_hunter"
	TotalLevels       = 5
)

func ValidGameType(gt string) bool {
	return gt == GameTypeRobotPath || gt == GameTypeBugHunter
}

func GetRobotLevels() []RobotLevel {
	key4 := Point{X: 2, Y: 0}
	key5 := Point{X: 1, Y: 4}

	return []RobotLevel{
		{
			Level:    1,
			Title:    "Kalibrasi Kemudi",
			GridSize: 5,
			Start:    Point{X: 0, Y: 3},
			StartDir: DirEast,
			Target:   Point{X: 2, Y: 1},
			Obstacles: []Point{
				{X: 0, Y: 1},
				{X: 1, Y: 1},
				{X: 3, Y: 3},
			},
			MaxSteps: 6,
		},
		{
			Level:    2,
			Title:    "Lorong Zig-Zag",
			GridSize: 5,
			Start:    Point{X: 1, Y: 0},
			StartDir: DirSouth,
			Target:   Point{X: 4, Y: 3},
			Obstacles: []Point{
				{X: 2, Y: 0},
				{X: 2, Y: 1},
				{X: 0, Y: 3},
				{X: 1, Y: 3},
				{X: 4, Y: 2},
				{X: 2, Y: 4},
			},
			MaxSteps: 11,
		},
		{
			Level:    3,
			Title:    "Efisiensi Memori",
			GridSize: 5,
			Start:    Point{X: 0, Y: 2},
			StartDir: DirEast,
			Target:   Point{X: 3, Y: 2},
			Obstacles: []Point{
				{X: 0, Y: 0},
				{X: 4, Y: 0},
				{X: 1, Y: 2},
				{X: 2, Y: 2},
				{X: 1, Y: 3},
				{X: 2, Y: 3},
				{X: 4, Y: 4},
			},
			MaxSteps: 8,
		},
		{
			Level:    4,
			Title:    "Otorisasi Kunci Akses",
			GridSize: 5,
			Start:    Point{X: 0, Y: 2},
			StartDir: DirEast,
			Target:   Point{X: 4, Y: 2},
			Key:      &key4,
			Obstacles: []Point{
				{X: 1, Y: 0},
				{X: 3, Y: 1},
				{X: 3, Y: 2},
				{X: 0, Y: 3},
				{X: 1, Y: 4},
			},
			MaxSteps: 13,
		},
		{
			Level:    5,
			Title:    "Ujian Labirin Presisi",
			GridSize: 5,
			Start:    Point{X: 4, Y: 4},
			StartDir: DirWest,
			Target:   Point{X: 0, Y: 0},
			Key:      &key5,
			Obstacles: []Point{
				{X: 1, Y: 0},
				{X: 1, Y: 1},
				{X: 4, Y: 1},
				{X: 2, Y: 2},
				{X: 0, Y: 3},
				{X: 3, Y: 3},
			},
			MaxSteps: 12,
		},
	}
}

func GetBugHunterLevels() []BugHunterLevel {
	return []BugHunterLevel{
		{
			Level:        1,
			Title:        "Kembalian Uang Pas Ditolak",
			BuggyBlockID: "b2",
			CorrectFixID: "b2_fix_gte",
		},
		{
			Level:        2,
			Title:        "Diskon Jumat Berkah Salah Hitung",
			BuggyBlockID: "b3",
			CorrectFixID: "b3_fix_sub",
		},
		{
			Level:        3,
			Title:        "Stok Es Jeruk Minus",
			BuggyBlockID: "b2",
			CorrectFixID: "b2_fix_and",
		},
		{
			Level:        4,
			Title:        "Antrean Nomor Ganda",
			BuggyBlockID: "b2",
			CorrectFixID: "b2_fix_prev",
		},
		{
			Level:        5,
			Title:        "Jebakan Urutan Voucher",
			BuggyBlockID: "b2",
			CorrectFixID: "b2_fix_range",
		},
	}
}
