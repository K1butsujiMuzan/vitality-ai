import Image from 'next/image'
import styles from './Team.module.scss'

const members = [
  { photo: 'artur', name: 'Артур Сабитов', role: 'Участник команды' },
  { photo: 'evgeniy', name: 'Евгений Кушниренко', role: 'Дизайн' },
  { photo: 'maxim', name: 'Максим Шишкин', role: 'Фронтенд' },
  { photo: 'polina', name: 'Полина Казакова', role: 'Бэкенд' },
  { photo: 'viktoriya', name: 'Виктория Глушенко', role: 'Менеджмент' },
]

export default function Team() {
  return (
    <section id="team" className={styles.section} aria-labelledby="team-title">
      <p className={styles.eyebrow}>КОМАНДА / Люди за продуктом</p>
      <div className={styles.heading} data-reveal>
        <h2 id="team-title">
          Разные навыки.
          <br />
          <span>Общая идея.</span>
        </h2>
        <p>
          Мы создаём VitalityDocs, чтобы работа с документами занимала меньше
          времени и оставляла больше пространства для решений.
        </p>
      </div>
      <div className={styles.members}>
        {members.map((member, index) => (
          <article key={member.photo} className={styles.member} data-reveal>
            <div className={styles.portrait}>
              <Image
                src={`/images/welcome/team/${member.photo}.jpg`}
                alt={member.name}
                width={400}
                height={500}
                sizes="(max-width: 480px) 85vw, (max-width: 760px) 45vw, (max-width: 1050px) 28vw, 240px"
              />
              <span aria-hidden="true">0{index + 1}</span>
            </div>
            <h3>{member.name}</h3>
            <p>{member.role}</p>
          </article>
        ))}
      </div>
    </section>
  )
}
