def make_class(client):
    priya = client.post("/students", json={"name": "Priya", "grade": 3}).json()
    ravi = client.post("/students", json={"name": "Ravi", "grade": 3}).json()
    quiz = client.post("/quizzes", json={"title": "Water cycle", "subject": "Science", "grade": 3}).json()
    plants = client.post("/quizzes", json={"title": "Plants", "subject": "EVS", "grade": 3}).json()
    mark = lambda q, s, score, out_of: client.post(  # noqa: E731
        "/attempts", json={"quiz_id": q["id"], "student_id": s["id"], "score": score, "max_score": out_of}
    ).json()
    return {
        "priya": priya,
        "ravi": ravi,
        "quiz": quiz,
        "plants": plants,
        "priya_water": mark(quiz, priya, 7, 10),
        "ravi_water": mark(quiz, ravi, 5, 10),
        "priya_plants": mark(plants, priya, 4, 5),
    }


# ---------- Create validation ----------


def test_create_student_trims_name(client):
    r = client.post("/students", json={"name": "  Priya Desai  ", "grade": 4})
    assert r.status_code == 200
    assert r.json()["name"] == "Priya Desai"


def test_create_student_rejects_blank_name_and_bad_grade(client):
    assert client.post("/students", json={"name": "   ", "grade": 3}).status_code == 422
    assert client.post("/students", json={"name": "Asha", "grade": 0}).status_code == 422
    assert client.post("/students", json={"name": "Asha", "grade": 50}).status_code == 422


def test_create_quiz_requires_title_subject_and_valid_grade(client):
    assert client.post("/quizzes", json={"title": "", "subject": "Maths", "grade": 2}).status_code == 422
    assert client.post("/quizzes", json={"title": "Fractions", "subject": " ", "grade": 2}).status_code == 422
    assert client.post("/quizzes", json={"title": "Fractions", "subject": "Maths", "grade": 9}).status_code == 422


def test_create_mark_rejects_out_of_range(client):
    c = make_class(client)
    body = {"quiz_id": c["quiz"]["id"], "student_id": c["ravi"]["id"]}
    r = client.post("/attempts", json={**body, "score": 11, "max_score": 10})
    assert r.status_code == 422
    assert "cannot be more than the total" in r.json()["detail"][0]["msg"]
    assert client.post("/attempts", json={**body, "score": -1, "max_score": 10}).status_code == 422
    assert client.post("/attempts", json={**body, "score": 1, "max_score": 0}).status_code == 422


# ---------- Edit / delete ----------


def test_edit_student(client):
    c = make_class(client)
    r = client.patch(f"/students/{c['priya']['id']}", json={"name": " Priya Desai ", "grade": 4})
    assert r.json() == {"id": c["priya"]["id"], "name": "Priya Desai", "grade": 4}
    assert client.patch(f"/students/{c['priya']['id']}", json={"grade": 9}).status_code == 422


def test_delete_student_removes_their_marks_only(client, db):
    c = make_class(client)
    assert client.delete(f"/students/{c['priya']['id']}").status_code == 204
    assert set(db.data["attempts"]) == {c["ravi_water"]["id"]}
    assert [s["name"] for s in client.get("/students").json()] == ["Ravi"]
    assert client.delete(f"/students/{c['priya']['id']}").status_code == 404


def test_quiz_grade_can_change_and_keeps_every_mark(client, db):
    c = make_class(client)
    marks_before = dict(db.data["attempts"])
    r = client.patch(f"/quizzes/{c['quiz']['id']}", json={"grade": 4})
    assert r.status_code == 200 and r.json()["grade"] == 4
    assert db.data["attempts"] == marks_before  # nothing deleted or moved
    back = client.patch(f"/quizzes/{c['quiz']['id']}", json={"grade": c["quiz"]["grade"]})
    assert back.json()["grade"] == c["quiz"]["grade"]
    assert client.patch(f"/quizzes/{c['quiz']['id']}", json={"title": "Water cycle check"}).json()["title"] == "Water cycle check"


def test_delete_quiz_removes_its_marks_only(client, db):
    c = make_class(client)
    assert client.delete(f"/quizzes/{c['plants']['id']}").status_code == 204
    assert c["priya_plants"]["id"] not in db.data["attempts"]
    assert c["priya_water"]["id"] in db.data["attempts"]


def test_edit_and_delete_mark(client):
    c = make_class(client)
    r = client.patch(f"/attempts/{c['priya_water']['id']}", json={"score": 9, "max_score": 10})
    assert r.json()["score"] == 9
    assert client.patch(f"/attempts/{c['priya_water']['id']}", json={"score": 12, "max_score": 10}).status_code == 422
    assert client.delete(f"/attempts/{c['ravi_water']['id']}").status_code == 204
    assert client.get(f"/students/{c['ravi']['id']}/attempts").json() == []


def test_teachers_cannot_touch_each_others_records(client, as_teacher):
    c = make_class(client)
    as_teacher("teacher-b")
    assert client.patch(f"/students/{c['priya']['id']}", json={"name": "x"}).status_code == 404
    assert client.delete(f"/quizzes/{c['quiz']['id']}").status_code == 404
    assert client.patch(f"/attempts/{c['priya_water']['id']}", json={"score": 1, "max_score": 10}).status_code == 404
    assert client.get("/students").json() == []


# ---------- Class summary ----------


def test_class_summary_returns_whole_class_in_one_call(client, as_teacher):
    c = make_class(client)
    as_teacher("teacher-b")
    client.post("/students", json={"name": "Other teacher's student", "grade": 2})
    as_teacher("teacher-a")

    summary = client.get("/class-summary").json()
    assert {s["name"] for s in summary["students"]} == {"Priya", "Ravi"}
    assert {q["title"] for q in summary["quizzes"]} == {"Water cycle", "Plants"}
    assert {a["id"] for a in summary["attempts"]} == {
        c["priya_water"]["id"],
        c["ravi_water"]["id"],
        c["priya_plants"]["id"],
    }
