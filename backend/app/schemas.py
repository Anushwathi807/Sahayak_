from datetime import date
from typing import Literal
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.icons import ICON_KEYS

_ICON_KEYS_TEXT = ", ".join(ICON_KEYS)


class IntentCategory(str, Enum):
    HYPERLOCAL_CONTENT = "hyperlocal_content"
    KNOWLEDGE_BASE = "knowledge_base"
    WORKSHEET = "worksheet"
    VISUAL_AID = "visual_aid"
    LESSON_PLAN = "lesson_plan"
    UNCLEAR = "unclear"


class Language(str, Enum):
    HINDI = "Hindi"
    ENGLISH = "English"
    MARATHI = "Marathi"
    TAMIL = "Tamil"


class IntentResult(BaseModel):
    category: IntentCategory = Field(description="The type of request the teacher made")
    language: Language = Field(
        description="The language the teacher wrote in. Pick the closest of the 4 supported languages."
    )
    summary: str = Field(description="One short sentence restating what the teacher wants")


class HyperlocalContentRequest(BaseModel):
    text: str = Field(description="The teacher's original request")
    language: Language = Field(description="The language to generate the content in")
    is_regenerate: bool = False


class HyperlocalContentResult(BaseModel):
    title: str = Field(description="A short title for the generated content")
    content: str = Field(description="The generated story or explanation, in the requested language")
    language: Language


class KnowledgeBaseRequest(BaseModel):
    text: str = Field(description="The student's question, as relayed by the teacher")
    language: Language = Field(description="The language to answer in")
    is_regenerate: bool = False


class KnowledgeBaseResult(BaseModel):
    explanation: str = Field(description="A short, simple, accurate explanation of the concept")
    analogy: str = Field(description="A relatable local analogy that makes the explanation easier to grasp")
    language: Language


class TextbookPageResult(BaseModel):
    subject: str = Field(description="The school subject this page covers, e.g. Science, Maths, Geography")
    topics: list[str] = Field(description="Key concepts/topics covered on this page, as short phrases")
    summary: str = Field(description="A short summary of what this page teaches, in plain English")
    full_text: str = Field(
        description="A faithful transcription of the page's main textual content, preserving "
        "the original wording as closely as possible (not a summary). Used to ground future "
        "answers in the actual textbook content."
    )


class MaterialReading(BaseModel):
    subject: str = Field(description="The school subject, e.g. Science, Maths, Tamil, Social Science")
    topics: list[str] = Field(description="Up to 6 key topics, as short phrases")
    summary: str = Field(
        description="What this material contains, in 2 or 3 short plain sentences a teacher can "
        "scan in seconds: the kind of material (textbook chapter, notes, question paper, worksheet, "
        "chart), the grade if visible, and what it covers"
    )
    full_text: str = Field(description="Faithful transcription of the main text, in its own language")


class CurriculumIngestRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    subject: str = Field(min_length=1, max_length=60)
    language: Language
    full_text: str
    # Shown in the saved-pages list so the teacher can tell pages apart, e.g. the page's topics.
    title: str = Field(default="", max_length=200)


class CurriculumIngestResult(BaseModel):
    chunks_stored: int
    source_id: str


class CurriculumSource(BaseModel):
    """One saved textbook page (all of its passages). id "legacy" groups passages saved before
    pages were tracked, so they can still be removed."""

    id: str
    subject: str
    language: str
    title: str
    passages: int
    saved_at: int | None = Field(default=None, description="Milliseconds since epoch")


class QuestionType(str, Enum):
    MCQ = "mcq"
    TRUE_FALSE = "true_false"
    FILL_BLANK = "fill_blank"
    SHORT_ANSWER = "short_answer"
    LONG_ANSWER = "long_answer"
    MATCH_THE_FOLLOWING = "match_the_following"
    DIAGRAM_BASED = "diagram_based"


class WorksheetSpecItem(BaseModel):
    """One bucket the teacher asked for, e.g. '10 MCQ questions worth 2 marks each'."""

    type: QuestionType
    marks: int = Field(description="Marks each question in this bucket is worth")
    count: int = Field(description="How many questions of this type/marks to generate")


class WorksheetRequest(BaseModel):
    subject: str
    topics: list[str]
    summary: str
    grades: list[int] = Field(description="Grade levels to generate worksheets for, e.g. [2, 4, 5]")
    language: Language
    spec: list[WorksheetSpecItem] = Field(description="The question composition the teacher chose")


class MatchPair(BaseModel):
    left: str
    right: str


class DiagramStage(BaseModel):
    label: str = Field(description="Short stage/step name, under 15 characters")
    icon: str = Field(
        description=f"The closest matching icon for this stage, chosen from exactly this list: "
        f"{_ICON_KEYS_TEXT}. A closely related icon (frog for a froglet, person for a farmer, "
        f"house for a village) is better than 'none'; use 'none' only if nothing is related."
    )


# What Gemini is asked to produce for one question (type/marks are fixed by our own code,
# not left to the model, so they can never come back wrong).
class WorksheetQuestionDraft(BaseModel):
    question: str
    options: list[str] | None = Field(
        default=None, description="4 options, ONLY if this is an mcq question. Null otherwise."
    )
    match_pairs: list[MatchPair] | None = Field(
        default=None,
        description="ONLY if this is a match_the_following question: 4-6 left/right pairs, "
        "where 'right' is the correct match for 'left'. Null otherwise.",
    )
    diagram_description: str | None = Field(
        default=None,
        description="ONLY if this is a diagram_based question: a short description of the diagram. Null otherwise.",
    )
    diagram_stages: list[DiagramStage] | None = Field(
        default=None,
        description="ONLY if this is a diagram_based question: 3-6 ordered stages of a cyclical "
        "process, each with a label and matching icon. We draw the actual diagram ourselves from "
        "these - do not generate any image or SVG. Null otherwise.",
    )
    diagram_hidden_index: int | None = Field(
        default=None,
        description="ONLY if this is a diagram_based question: the 0-based index into diagram_stages "
        "that should be left blank on the diagram for the student to identify (the answer). Null otherwise.",
    )
    diagram_svg: str | None = Field(
        default=None,
        description="Leave this null. It is filled in by our own code, not by you.",
    )
    answer: str = Field(
        description="The correct answer, for the teacher's reference. For match_the_following, "
        "summarize the correct pairing as text."
    )


class QuestionDraftBatch(BaseModel):
    questions: list[WorksheetQuestionDraft]


class WorksheetQuestion(WorksheetQuestionDraft):
    type: QuestionType
    marks: int


class GradeWorksheet(BaseModel):
    grade: int
    title: str
    instructions: str = Field(description="One short instruction line for students, e.g. 'Answer all questions'")
    questions: list[WorksheetQuestion]
    total_marks: int = 0
    language: Language


class WorksheetResult(BaseModel):
    worksheets: list[GradeWorksheet]


class DiagramLayout(str, Enum):
    CYCLE = "cycle"
    SEQUENCE = "sequence"
    BLOCK = "block"


class VisualAidStage(DiagramStage):
    explanation: str = Field(
        description="3-4 short, simple sentences in the requested language: what happens at this "
        "stage and how, why it matters for the next stage, and an everyday village example"
    )


class LabelPlacement(BaseModel):
    stage: int = Field(description="The stage number, starting at 1")
    x: int = Field(description="Horizontal position from 0 (left edge) to 1000 (right edge)")
    y: int = Field(description="Vertical position from 0 (top edge) to 1000 (bottom edge)")


class LabelPlacements(BaseModel):
    placements: list[LabelPlacement]
    has_writing: bool = Field(
        description="True if any letters, words, numbers or scribbled text appear anywhere in the picture"
    )


class VisualAidRequest(BaseModel):
    text: str = Field(description="The teacher's description of what they want drawn")
    language: Language


class VisualAidDraft(BaseModel):
    title: str = Field(description="A short title for the visual aid in the requested language")
    layout: DiagramLayout = Field(
        description="'cycle' if the process repeats (e.g. water cycle), 'sequence' if it's a "
        "one-way process with a clear start and end (e.g. a plant growing from seed to tree), "
        "'block' if the teacher asks for a block diagram, flowchart or workflow"
    )
    stages: list[VisualAidStage] = Field(
        description="3-6 ordered stages, each with a label, matching icon and explanation"
    )
    caption: str = Field(
        description="One short sentence telling the teacher how to redraw this simply on a blackboard"
    )
    scene: str = Field(
        description="In English: a description of one picture an illustrator should draw to show "
        "the whole process, naming every object, where it sits and arrows showing movement"
    )


class VisualAidResult(BaseModel):
    title: str
    layout: DiagramLayout
    stages: list[VisualAidStage]
    svg: str
    caption: str
    language: Language
    image: str | None = Field(default=None, description="The illustration as a JPEG data URL")
    image_note: str | None = Field(default=None, description="Why there is no illustration, if there is none")
    label_positions: list[LabelPlacement] | None = Field(
        default=None, description="Where each stage label sits on the illustration, if it could be placed"
    )


class SimplifiedText(BaseModel):
    text: str = Field(description="The simplified version of the given text")


class ContentType(str, Enum):
    HYPERLOCAL_CONTENT = "hyperlocal_content"
    KNOWLEDGE_BASE = "knowledge_base"


class SimplifyRequest(BaseModel):
    text: str
    language: Language
    content_type: ContentType


class TranslateRequest(BaseModel):
    text: str
    target_language: Language
    content_type: ContentType


class EditRequest(BaseModel):
    text: str
    instruction: str
    language: Language
    content_type: ContentType


class ReviewTextResult(BaseModel):
    text: str


class ActivityType(str, Enum):
    DIRECT_TEACHING = "direct_teaching"
    INDEPENDENT_WORKSHEET = "independent_worksheet"
    GROUP_ACTIVITY = "group_activity"
    PEER_READING = "peer_reading"


class SubjectTopics(BaseModel):
    subject: str = Field(description="Subject name, e.g. Science, Math")
    topics: list[str] = Field(description="One or more topics to cover for this subject that day")
    grades: list[int] = Field(description="Which grades take this subject, e.g. [1, 2]")


class DayPlanInput(BaseModel):
    day: str = Field(description="A weekday name: Monday, Tuesday, Wednesday, Thursday, or Friday")
    subjects: list[SubjectTopics] = Field(
        description="One or more subjects covered that day, each with its own topics and grades"
    )


class LessonPlanRequest(BaseModel):
    day_plan: list[DayPlanInput] = Field(
        description="Which subjects/topics/grades to cover on which days - only include days "
        "you want active; days left out get no plan. Each subject specifies its own grades."
    )
    language: Language


# What Gemini is asked to produce for one grade's single (day, subject) slot (activity type, day,
# subject, and topics are all fixed by the teacher/our rotation logic - the model only writes
# the activity description).
class DayContentDraft(BaseModel):
    description: str = Field(
        description="1-2 sentences describing what the grade will actually do for this subject "
        "that day, covering the given topic(s) and matching the given activity type"
    )


class WeekContentDraftBatch(BaseModel):
    days: list[DayContentDraft] = Field(
        description="Exactly one entry per (day, subject) slot given, in the same order"
    )


class DayPlanEntry(BaseModel):
    grade: int
    subject: str
    activity_type: ActivityType
    topics: list[str]
    description: str


class DayPlan(BaseModel):
    day: str
    entries: list[DayPlanEntry]


class LessonPlanResult(BaseModel):
    days: list[DayPlan]
    language: Language


class StudentCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=80)
    grade: int = Field(ge=1, le=8)


class StudentUpdateRequest(BaseModel):
    """Partial update: only the fields sent are changed."""

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=1, max_length=80)
    grade: int | None = Field(default=None, ge=1, le=8)


class Student(BaseModel):
    id: str
    name: str
    grade: int


class QuizCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=120)
    subject: str = Field(min_length=1, max_length=60)
    grade: int = Field(ge=1, le=8)


class QuizUpdateRequest(BaseModel):
    """Partial update: only the fields sent are changed."""

    model_config = ConfigDict(str_strip_whitespace=True)

    title: str | None = Field(default=None, min_length=1, max_length=120)
    subject: str | None = Field(default=None, min_length=1, max_length=60)
    grade: int | None = Field(default=None, ge=1, le=8)


class Quiz(BaseModel):
    id: str
    title: str
    subject: str
    grade: int


class _MarkFields(BaseModel):
    score: float = Field(ge=0)
    max_score: float = Field(gt=0)

    @model_validator(mode="after")
    def score_within_max(self):
        if self.score > self.max_score:
            raise ValueError("The mark cannot be more than the total marks.")
        return self


class AttemptCreateRequest(_MarkFields):
    quiz_id: str = Field(min_length=1)
    student_id: str = Field(min_length=1)


class AttemptUpdateRequest(_MarkFields):
    pass


class Attempt(BaseModel):
    id: str
    quiz_id: str
    student_id: str
    score: float
    max_score: float


class MaterialSource(str, Enum):
    CLASSROOM = "classroom"  # already in a school: chart paper, chalk, scissors, glue
    HOME_OR_VILLAGE = "home_or_village"  # collected free: bottles, leaves, clay, old newspaper
    BUY = "buy"  # has to be bought, at low cost


class ProjectMaterialDraft(BaseModel):
    item: str = Field(description="One material, as a short name, in the requested language")
    quantity: str = Field(description="How much one group needs, e.g. '2 sheets' or '1 plastic bottle'")
    source: MaterialSource = Field(
        description="classroom = normally already in a school; home_or_village = students can bring "
        "it free from home or collect it locally; buy = must be bought. Prefer free materials."
    )
    approx_cost_inr: int | None = Field(
        default=None, description="Only when source is buy: rough cost in rupees for one group"
    )


class ProjectIdeaDraft(BaseModel):
    grade: int = Field(description="The grade this project is pitched at; one of the requested grades")
    title: str = Field(description="A short, catchy project title")
    format: str = Field(
        description="The kind of project, e.g. Working model, Experiment, Survey, Poster, Field visit, "
        "Role play, Chart, Booklet"
    )
    summary: str = Field(description="Two or three sentences: what students make or find out")
    learning_goal: str = Field(description="The concept from the topic that this project teaches")
    group_size: str = Field(description="e.g. 'Groups of 4' or 'Individual'")
    duration: str = Field(description="How long it takes, e.g. '3 class periods' or '1 week at home'")
    steps: list[str] = Field(description="4 to 7 short numbered-style steps students follow")
    materials: list[ProjectMaterialDraft] = Field(description="Everything one group needs, 3 to 10 items")
    safety_note: str | None = Field(default=None, description="Only if there is a real safety point")
    assessment: list[str] = Field(description="3 or 4 things the teacher checks when grading the project")


class ProjectIdeasDraft(BaseModel):
    topic_summary: str = Field(description="One or two sentences on what the source topic covers")
    ideas: list[ProjectIdeaDraft]


class ProjectMaterial(ProjectMaterialDraft):
    pass


class ProjectIdea(ProjectIdeaDraft):
    estimated_cost_inr: int = Field(description="Sum of the bought materials for one group; 0 when free")


class MaterialChecklistItem(BaseModel):
    """One material across all the ideas, so the teacher can collect or buy it once."""

    item: str
    source: MaterialSource
    used_by: list[str]  # idea titles
    quantities: list[str]  # "<idea title>: <quantity>"
    approx_cost_inr: int | None = None


class ProjectIdeasResult(BaseModel):
    topic: str
    subject: str
    language: Language
    grades: list[int]
    topic_summary: str
    ideas: list[ProjectIdea]
    materials: list[MaterialChecklistItem]


class ClassSummary(BaseModel):
    """Everything the Students, Analytics and At a glance views need, in one request."""

    students: list[Student]
    quizzes: list[Quiz]
    attempts: list[Attempt]


class ContentKind(str, Enum):
    HYPERLOCAL = "hyperlocal"
    KNOWLEDGE_BASE = "knowledge_base"
    VISUAL_AID = "visual_aid"
    WORKSHEET = "worksheet"
    PROJECT = "project"
    TERM_PLAN = "term_plan"
    READING_PASSAGE = "reading_passage"


class ContentCreateRequest(BaseModel):
    kind: ContentKind
    # The generator's own request and result, stored as-is so the page can reopen them exactly.
    request: dict
    result: dict
    # Only for moving items saved in the browser earlier, so they keep their original date.
    created_at: int | None = Field(default=None, ge=0)


class ContentUpdateRequest(BaseModel):
    result: dict


class ContentSummary(BaseModel):
    id: str
    kind: ContentKind
    title: str
    language: str
    created_at: int = Field(description="Milliseconds since epoch")


class ContentEntry(ContentSummary):
    request: dict
    result: dict


class DailyNuggetDraft(BaseModel):
    subject: str = Field(description="The school subject the fact belongs to, in the requested language, e.g. 'Science'")
    fact: str = Field(
        description="2-3 complete sentences: the true, surprising fact, then why it happens or why it matters. "
        "Every sentence finished; no trailing ellipsis."
    )
    question: str = Field(description="One short question the teacher can ask the class about the fact")


class DailyNuggetResult(BaseModel):
    fact: str
    grade: int
    language: Language
    date: str
    subject: str = ""
    question: str = ""


# --- Term and exam planner -------------------------------------------------------------------


class TermChapter(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=120)
    periods: int | None = Field(default=None, ge=1, le=200, description="Periods it needs; empty = share evenly")


class TermSubject(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=60)
    grades: list[int] = Field(default_factory=list)
    periods_per_week: int = Field(ge=1, le=20)
    chapters: list[TermChapter] = Field(min_length=1, max_length=60)


class TermEvent(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=80)
    start: date
    end: date | None = None

    @model_validator(mode="after")
    def end_after_start(self):
        if self.end and self.end < self.start:
            raise ValueError(f"'{self.name}' ends before it starts.")
        return self


class SchoolEvent(TermEvent):
    """A school event (sports day, parents' meeting, annual day). It may or may not stop teaching."""

    no_teaching: bool = Field(default=True, description="True if no regular classes happen that day")


class TermPlanRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(default="", max_length=120)
    start_date: date
    end_date: date
    # 0 = Monday ... 6 = Sunday. Most schools in India also work on Saturday.
    school_days: list[int] = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5])
    # Saturdays off by rule: none, second (2nd of each month) or second_fourth.
    saturday_rule: Literal["none", "second", "second_fourth"] = "none"
    holidays: list[TermEvent] = Field(default_factory=list)
    events: list[SchoolEvent] = Field(default_factory=list)
    exams: list[TermEvent] = Field(default_factory=list)
    revision_days: int = Field(default=3, ge=0, le=15, description="School days kept for revision before each exam")
    subjects: list[TermSubject] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def check_dates(self):
        if self.end_date < self.start_date:
            raise ValueError("The term ends before it starts.")
        if (self.end_date - self.start_date).days > 400:
            raise ValueError("Plan at most one school year at a time.")
        if not self.school_days or any(d < 0 or d > 6 for d in self.school_days):
            raise ValueError("Choose at least one school day in the week.")
        return self


class WeekSubjectPlan(BaseModel):
    subject: str
    chapters: list[str]
    revision_for: str | None = None


class TermWeek(BaseModel):
    start: date
    end: date
    teaching_days: int
    events: list[str]
    subjects: list[WeekSubjectPlan]


class ChapterSchedule(BaseModel):
    title: str
    periods: float
    starts: date | None
    ends: date | None


class SubjectSummary(BaseModel):
    subject: str
    periods_needed: float
    periods_available: float
    fits: bool
    chapters: list[ChapterSchedule]


class ExamPaper(BaseModel):
    day: date
    subjects: list[str]


class ExamTimetable(BaseModel):
    exam: str
    papers: list[ExamPaper]
    revision: list[ExamPaper] = Field(default_factory=list, description="Which subjects to revise on each revision day")


class TermPlanResult(BaseModel):
    title: str
    weeks: list[TermWeek]
    subjects: list[SubjectSummary]
    teaching_days: int
    warnings: list[str]
    exam_timetables: list[ExamTimetable] = Field(default_factory=list)
    holidays_count: int = 0
    events_count: int = 0


# --- Parent messages ---------------------------------------------------------------------------


class ParentMessageRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    student_id: str = Field(min_length=1)
    language: Language
    teacher_note: str = Field(default="", max_length=500)
    teacher_name: str = Field(default="", max_length=80)


class ParentMessageDraft(BaseModel):
    message: str = Field(description="The message to the parents, ready to send")


class ParentMessageResult(BaseModel):
    student_name: str
    grade: int
    language: Language
    message: str
    marks_used: int = Field(description="How many recorded marks the message is based on")


# --- Marking an answer sheet from a photo ------------------------------------------------------


class AnswerCheckDraft(BaseModel):
    number: int = Field(description="The question number from the answer key, starting at 1")
    student_answer: str = Field(description="What the student wrote, copied as written. Empty if blank.")
    marks_awarded: float = Field(description="Marks for this answer, from 0 up to the question's marks")
    feedback: str = Field(description="One short line for the teacher: why marks were given or taken")
    legible: bool = Field(description="False if the handwriting could not be read with confidence")


class AnswerSheetDraft(BaseModel):
    answers: list[AnswerCheckDraft]


class QuestionMark(BaseModel):
    number: int
    question: str
    type: QuestionType
    max_marks: int
    correct_answer: str
    student_answer: str
    marks_awarded: float
    feedback: str
    needs_review: bool


class AnswerSheetResult(BaseModel):
    questions: list[QuestionMark]
    total: float
    max_total: int
    needs_review: int


# --- Reading check -----------------------------------------------------------------------------


class ReadingPassageRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    grade: int = Field(ge=1, le=8)
    language: Language
    topic: str = Field(default="", max_length=120)


class ReadingPassageDraft(BaseModel):
    title: str = Field(description="A short title")
    text: str = Field(description="The passage, in plain sentences, no title, no questions")


class ReadingPassage(BaseModel):
    title: str
    text: str
    grade: int
    language: Language
    word_count: int


class ReadingTranscript(BaseModel):
    transcript: str = Field(description="Exactly what the child said, word for word, mistakes included")


class ReadingLevel(str, Enum):
    INDEPENDENT = "independent"  # 95% or more read correctly
    INSTRUCTIONAL = "instructional"  # 90-94%
    FRUSTRATION = "frustration"  # under 90%: the passage is too hard for now


class WordMiscue(BaseModel):
    expected: str = Field(description="Word in the passage; empty for an extra word the child added")
    said: str = Field(description="What the child said instead; empty if the word was skipped")
    kind: str = Field(description="substituted, skipped or added")


class MarkedWord(BaseModel):
    """One passage word as the child read it, for the marked-up passage the teacher sees."""

    word: str = Field(description="The word as printed in the passage")
    status: str = Field(description="correct, substituted or skipped")
    said: str = Field(default="", description="What the child said instead, for substituted words")


class ReadingCheckResult(BaseModel):
    id: str | None = None
    student_id: str | None = None
    passage_title: str
    transcript: str
    words_in_passage: int
    words_correct: int
    accuracy: float = Field(description="Percent of passage words read correctly")
    words_correct_per_minute: float
    duration_seconds: float
    level: ReadingLevel
    miscues: list[WordMiscue]
    marked: list[MarkedWord] = Field(default_factory=list)
    created_at: int | None = Field(default=None, description="Milliseconds since epoch")
